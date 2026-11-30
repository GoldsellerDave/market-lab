-- EcoLogic Learn: research data in the CMU DataShop style (learn/docs/DATA-SPEC.md, "Research export").
-- Run after schema_steps.sql. Safe to run again.
--   1. ec_steps gets kc_version (which version of the skill map tagged the row).
--   2. ec_hist_steps: the answers saved inside ec_attempts since November 2026, unpacked one row per answer
--      (first tries only: those answers were saved before every try was logged).
--   3. Admins (the app's owner), a secret salt for anonymous student ids, alternative skill maps (KC models)
--      and experiment groups (conditions).
--   4. ec_admin_steps: the whole log for research, admin only, students as anonymous ids, a page of students at a time.

-- 1. Skill-map version on every logged step
alter table ec_steps add column if not exists kc_version smallint;

create or replace function ec_log_steps(p_token uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users; r jsonb; n int := 0;
begin
  u := ec_user_of(p_token);
  if u.role <> 'student' then return 0; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 or length(p_rows::text) > 200000 then
    raise exception 'bad-steps' using errcode = 'P0001';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    continue when coalesce(r->>'item_id', '') = '' or coalesce(r->>'outcome', '') not in ('correct', 'incorrect', 'hint', 'partial', 'skip');
    insert into ec_steps(user_id, class_code, session_id, client_t, unit, activity, mode, item_id, item_version, step, template, params,
      kc, kc_version, attempt, outcome, score, max_score, response, diagnosis, help, band, confidence, duration_ms, level, condition)
    values (u.id, u.class_code, left(coalesce(r->>'session_id', ''), 40),
      case when (r->>'client_t') ~ '^\d{4}-\d\d-\d\dT' then (r->>'client_t')::timestamptz end,
      left(coalesce(r->>'unit', ''), 12), left(coalesce(r->>'activity', ''), 40),
      case when r->>'mode' in ('practice', 'checkpoint', 'review', 'live', 'exam') then r->>'mode' else 'practice' end,
      left(r->>'item_id', 60), left(coalesce(r->>'item_version', ''), 16), left(coalesce(r->>'step', ''), 20),
      left(r->>'template', 40), case when jsonb_typeof(r->'params') = 'object' and length((r->'params')::text) < 2000 then r->'params' end,
      coalesce((select array_agg(left(x, 40)) from (select x from jsonb_array_elements_text(case when jsonb_typeof(r->'kc') = 'array' then r->'kc' else '[]' end) x limit 8) k), '{}'),
      case when (r->>'kc_version') ~ '^\d{1,3}$' then (r->>'kc_version')::smallint end,
      case when (r->>'attempt') ~ '^\d{1,3}$' then greatest(1, least((r->>'attempt')::int, 50)) else 1 end, r->>'outcome',
      case when (r->>'score') ~ '^-?\d+(\.\d+)?$' then (r->>'score')::numeric end, case when (r->>'max_score') ~ '^\d+(\.\d+)?$' then (r->>'max_score')::numeric end, left(r->>'response', 400), left(r->>'diagnosis', 40),
      coalesce((select array_agg(left(x, 20)) from (select x from jsonb_array_elements_text(case when jsonb_typeof(r->'help') = 'array' then r->'help' else '[]' end) x limit 8) h), '{}'),
      case when (r->>'band') ~ '^[0-3]$' then (r->>'band')::int end,
      case when (r->>'confidence') ~ '^[1-3]$' then (r->>'confidence')::smallint end,
      case when (r->>'duration_ms') ~ '^\d{1,9}$' then least((r->>'duration_ms')::int, 3600000) end,
      case when (r->>'level') ~ '^[0-2]$' then (r->>'level')::int end,
      left(coalesce(r->>'condition', ''), 40));
    n := n + 1;
  end loop;
  return n;
end $$;

-- 2. Earlier answers, one row per answer. Skill tags are added in the browser (js/kcmap.js), from the item ids.
-- Scenario attempts are saved as activity sc-<scenario>; in the step log they are activity scen.
create or replace view ec_hist_steps with (security_invoker = true) as
select a.id as attempt_id, n.ord as ord, jsonb_array_length(a.answers) as n_answers, a.user_id, a.class_code, a.created_at, a.seconds,
  a.unit, case when a.activity like 'sc-%' then 'scen' else a.activity end as activity, a.activity as raw_activity,
  n.e->>'id' as item_id, case when (n.e->>'level') ~ '^[0-3]$' then (n.e->>'level')::int end as level,
  (n.e->>'first_try') in ('true', '1') as first_try, n.e->>'trap' as trap,
  left(coalesce(n.e->>'pick', n.e->>'text'), 400) as response,
  case when (n.e->>'score') ~ '^\d+(\.\d+)?$' then (n.e->>'score')::numeric end as score,
  case when (n.e->>'marks') ~ '^\d+(\.\d+)?$' then (n.e->>'marks')::numeric end as marks,
  (n.e->>'hinted') in ('true', '1') as hinted, (n.e->>'revealed') in ('true', '1') as revealed, n.e->>'block' as block
from ec_attempts a
cross join lateral jsonb_array_elements(case when jsonb_typeof(a.answers) = 'array' then a.answers else '[]'::jsonb end) with ordinality as n(e, ord)
where jsonb_typeof(n.e) = 'object' and n.e ? 'first_try' and coalesce(n.e->>'id', '') not in ('', 'meta');
revoke all on ec_hist_steps from public, anon, authenticated;

-- 3. Admins, secret salt, skill maps, experiment groups
create table if not exists ec_admins (user_id uuid primary key references ec_users(id) on delete cascade, created_at timestamptz not null default now());
create table if not exists ec_secrets (name text primary key, value text not null);
insert into ec_secrets(name, value) values ('anon_salt', encode(extensions.gen_random_bytes(24), 'hex')) on conflict (name) do nothing;

-- Alternative skill maps. A map row re-tags steps: activity, item and from_kc are LIKE patterns (null = any); the most
-- specific matching row wins (most non-null patterns); no match keeps the Default tag. "coarse" (one skill per
-- syllabus unit) is built into the Research page as the baseline a finer map has to beat.
create table if not exists ec_kc_models (id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,30}$'), name text not null, note text not null default '', created_at timestamptz not null default now());
create table if not exists ec_kc_map (id bigserial primary key, model text not null references ec_kc_models(id) on delete cascade,
  activity text, item text, from_kc text, kc text[] not null);
insert into ec_kc_models(id, name, note) values ('coarse', 'One skill per unit', 'Built in: each step tagged with its syllabus unit (1.1 to 2.6). The baseline a finer map must beat.') on conflict (id) do nothing;

-- Experiment groups (PILOT.md). One row per student or per class: name = the experiment (fade, warm, conf),
-- arm = A or B. Nothing runs until rows are added: assigning students is the owner's decision.
create table if not exists ec_conditions (id bigserial primary key, user_id uuid references ec_users(id) on delete cascade, class_code text,
  name text not null check (name ~ '^[a-z0-9-]{1,20}$'), arm text not null check (arm ~ '^[A-Z]$'),
  starts date, ends date, check (user_id is not null or class_code is not null));

alter table ec_admins enable row level security; alter table ec_secrets enable row level security; alter table ec_kc_models enable row level security;
alter table ec_kc_map enable row level security; alter table ec_conditions enable row level security;
revoke all on ec_admins, ec_secrets, ec_kc_models, ec_kc_map, ec_conditions from anon, authenticated;
revoke all on sequence ec_kc_map_id_seq, ec_conditions_id_seq from anon, authenticated;

-- The owner's teacher account is the first admin. Add others with: insert into ec_admins(user_id) select id from ec_users where username = '...';
insert into ec_admins(user_id) select id from ec_users where username = 'david' and role = 'teacher' on conflict do nothing;

create or replace function ec_admin_of(p_token uuid) returns ec_users
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users;
begin
  u := ec_user_of(p_token);
  if u.role <> 'teacher' or not exists (select 1 from ec_admins where user_id = u.id) then raise exception 'admins-only' using errcode = 'P0001'; end if;
  return u;
end $$;

-- A student's experiment groups now, as 'fade:A,warm:B' (empty when none). The app passes it to the step log.
create or replace function ec_my_condition(p_token uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users;
begin
  u := ec_user_of(p_token);
  return coalesce((select string_agg(x.name || ':' || x.arm, ',' order by x.name) from (
    select distinct on (c.name) c.name, c.arm from ec_conditions c
    where (c.user_id = u.id or (c.user_id is null and c.class_code = u.class_code))
      and (c.starts is null or c.starts <= current_date) and (c.ends is null or c.ends >= current_date)
    order by c.name, (c.user_id is not null) desc, c.id desc) x), '');
end $$;

create or replace function ec_admin_kc_models(p_token uuid) returns json
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform ec_admin_of(p_token);
  return coalesce((select json_agg(json_build_object('id', m.id, 'name', m.name, 'note', m.note,
    'map', coalesce((select json_agg(json_build_object('activity', r.activity, 'item', r.item, 'from_kc', r.from_kc, 'kc', r.kc) order by r.id) from ec_kc_map r where r.model = m.id), '[]'))
    order by m.created_at) from ec_kc_models m), '[]');
end $$;

-- 4. The research log, a page of students at a time (students in anonymous-id order, each student's rows in time
-- order, so the Research page can count practice opportunities across pages). Real students only; test accounts
-- when p_test. Earlier answers (ec_hist_steps) are included only before the student's first logged step of the same
-- activity, so nothing is counted twice. Row (array): anon, time, session, source, class, unit, activity, mode, item,
-- item version, step, template, kc, kc version, attempt, outcome, score, max score, response, diagnosis, help, band,
-- confidence, duration ms, level, condition, test.
create or replace function ec_admin_steps(p_token uuid, p_from timestamptz default null, p_to timestamptz default null,
  p_test boolean default false, p_after text default '', p_students int default 25) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare salt text; lim int := greatest(1, least(coalesce(p_students, 25), 100)); res json; last_anon text;
begin
  perform ec_admin_of(p_token);
  select value into salt from ec_secrets where name = 'anon_salt';
  with st as (
    select u.id, 'S' || left(encode(digest(salt || u.id::text, 'sha256'), 'hex'), 12) as anon, u.is_test
    from ec_users u where u.role = 'student' and (p_test or not u.is_test)
  ), pick as (
    select * from st where anon > coalesce(p_after, '') order by anon limit lim
  ), firstlog as (
    select s.user_id, s.activity, min(coalesce(s.client_t, s.created_at)) as t0 from ec_steps s join pick p on p.id = s.user_id group by 1, 2
  ), rows_ as (
    select p.anon, coalesce(s.client_t, s.created_at) as t, s.id as ord, json_build_array(p.anon, coalesce(s.client_t, s.created_at), s.session_id, 'log', s.class_code,
      s.unit, s.activity, s.mode, s.item_id, s.item_version, s.step, s.template, s.kc, s.kc_version, s.attempt, s.outcome, s.score, s.max_score,
      s.response, s.diagnosis, s.help, s.band, s.confidence, s.duration_ms, s.level, s.condition, p.is_test) as r
    from ec_steps s join pick p on p.id = s.user_id
    where (p_from is null or coalesce(s.client_t, s.created_at) >= p_from) and (p_to is null or coalesce(s.client_t, s.created_at) < p_to)
    union all
    select p.anon, h.created_at - make_interval(secs => (h.n_answers - h.ord)) as t, h.attempt_id * 1000 + h.ord as ord,
      json_build_array(p.anon, h.created_at - make_interval(secs => (h.n_answers - h.ord)), 'a' || h.attempt_id, 'hist', h.class_code, h.unit, h.activity,
        case when h.activity in ('p1a', 'p1b', 'p2a', 'p2b') then 'exam' when h.activity in ('check', 'baseline') then 'checkpoint' when h.activity = 'review' then 'review' else 'practice' end,
        h.item_id, '', '', h.raw_activity, '{}'::text[], null, 1,
        case when h.first_try then 'correct' when h.score > 0 then 'partial' else 'incorrect' end, h.score, h.marks,
        h.response, h.trap, case when h.revealed then array['explained'] when h.hinted then array['hint'] else '{}'::text[] end,
        null, null, null, h.level, '', p.is_test) as r
    from ec_hist_steps h join pick p on p.id = h.user_id
    left join firstlog f on f.user_id = h.user_id and f.activity = h.activity
    where (f.t0 is null or h.created_at < f.t0)
      and (p_from is null or h.created_at >= p_from) and (p_to is null or h.created_at < p_to)
  )
  select json_build_object('rows', coalesce((select json_agg(r order by anon, t, ord) from rows_), '[]'),
    'next', case when (select count(*) from pick) = lim then (select max(anon) from pick) end) into res;
  return res;
end $$;

revoke all on function ec_admin_of(uuid) from public, anon, authenticated;
revoke all on function ec_my_condition(uuid), ec_admin_kc_models(uuid), ec_admin_steps(uuid, timestamptz, timestamptz, boolean, text, int) from public;
grant execute on function ec_my_condition(uuid), ec_admin_kc_models(uuid), ec_admin_steps(uuid, timestamptz, timestamptz, boolean, text, int) to anon, authenticated;
