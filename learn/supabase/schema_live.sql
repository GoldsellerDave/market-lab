-- EcoLogic Learn: live lessons (teacher-led, synchronous). ROADMAP.md, live-session engine.
-- Run after schema.sql. Safe to run again. Row-level security on, no public rights: everything goes through the
-- token-checked functions below.
--
-- How it works: the teacher's console owns a session. It publishes the shared state (what is on screen, timers, teams,
-- scores) with ec_live_set; students fetch it with ec_live_get (a version number keeps unchanged polls tiny). Students'
-- answers are events (ec_live_submit) that the console reads with ec_live_feed and folds into the state. Because the
-- events are kept, a console that reloads rebuilds the lesson exactly; a student who reloads simply rejoins.
-- Every answer is also logged to ec_steps by the student's device (mode live).

create table if not exists ec_live_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^\d{6}$'),
  class_code text not null,
  teacher_id uuid not null references ec_users(id) on delete cascade,
  title text not null default '',
  state jsonb not null default '{}',
  version int not null default 0,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists ec_live_code_open on ec_live_sessions(code) where ended_at is null;
create index if not exists ec_live_class_open on ec_live_sessions(class_code) where ended_at is null;

create table if not exists ec_live_members (
  session_id uuid not null references ec_live_sessions(id) on delete cascade,
  user_id uuid not null references ec_users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (session_id, user_id)
);

create table if not exists ec_live_events (
  id bigserial primary key,
  session_id uuid not null references ec_live_sessions(id) on delete cascade,
  user_id uuid not null references ec_users(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z-]{1,20}$'),
  item text not null default '',
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists ec_live_events_session on ec_live_events(session_id, id);

alter table ec_live_sessions enable row level security; alter table ec_live_members enable row level security; alter table ec_live_events enable row level security;
revoke all on ec_live_sessions, ec_live_members, ec_live_events from anon, authenticated;
revoke all on sequence ec_live_events_id_seq from anon, authenticated;

create or replace function ec_live_owned(p_token uuid, p_id uuid) returns ec_live_sessions
language plpgsql security definer set search_path = public, extensions as $$
declare t ec_users; s ec_live_sessions;
begin
  t := ec_teacher_of(p_token);
  select * into s from ec_live_sessions where id = p_id;
  if s.id is null then raise exception 'no-such-session' using errcode = 'P0001'; end if;
  if s.teacher_id <> t.id and not t.is_admin then raise exception 'not-your-class' using errcode = 'P0001'; end if;
  return s;
end $$;

-- Teacher: start a live lesson for a class (ends any other open lesson of that class). Returns id and 6-digit code.
create or replace function ec_live_start(p_token uuid, p_code text, p_title text, p_state jsonb) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare t ec_users; c ec_classes; k text; s ec_live_sessions; i int := 0;
begin
  t := ec_teacher_of(p_token);
  c := ec_require_class(t, p_code);
  if length(coalesce(p_state, '{}')::text) > 200000 then raise exception 'too-big' using errcode = 'P0001'; end if;
  update ec_live_sessions set ended_at = now() where class_code = c.code and ended_at is null;
  loop
    k := lpad((floor(random() * 1000000))::int::text, 6, '0'); i := i + 1;
    exit when not exists (select 1 from ec_live_sessions where code = k and ended_at is null) or i > 20;
  end loop;
  insert into ec_live_sessions(code, class_code, teacher_id, title, state, version)
    values (k, c.code, t.id, left(coalesce(p_title, ''), 80), coalesce(p_state, '{}'), 1) returning * into s;
  return json_build_object('id', s.id, 'code', s.code, 'class_code', s.class_code, 'version', s.version);
end $$;

-- Teacher: the open lessons they own (to resume after a reload)
create or replace function ec_live_mine(p_token uuid) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare t ec_users;
begin
  t := ec_teacher_of(p_token);
  return coalesce((select json_agg(json_build_object('id', s.id, 'code', s.code, 'class_code', s.class_code, 'title', s.title, 'state', s.state,
    'version', s.version, 'created_at', s.created_at) order by s.created_at desc) from ec_live_sessions s where s.teacher_id = t.id and s.ended_at is null), '[]');
end $$;

-- Teacher: publish the shared state. Returns the new version.
create or replace function ec_live_set(p_token uuid, p_id uuid, p_state jsonb) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare s ec_live_sessions;
begin
  s := ec_live_owned(p_token, p_id);
  if s.ended_at is not null then raise exception 'session-ended' using errcode = 'P0001'; end if;
  if length(coalesce(p_state, '{}')::text) > 200000 then raise exception 'too-big' using errcode = 'P0001'; end if;
  update ec_live_sessions set state = coalesce(p_state, '{}'), version = version + 1 where id = p_id returning version into s.version;
  return s.version;
end $$;

create or replace function ec_live_end(p_token uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform ec_live_owned(p_token, p_id);
  update ec_live_sessions set ended_at = coalesce(ended_at, now()) where id = p_id;
end $$;

-- Teacher: who is here and the answers since an event id (all of them from 0, for a rebuild)
create or replace function ec_live_feed(p_token uuid, p_id uuid, p_after bigint default 0) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare s ec_live_sessions;
begin
  s := ec_live_owned(p_token, p_id);
  return json_build_object(
    'members', coalesce((select json_agg(json_build_object('user_id', m.user_id, 'name', coalesce(nullif(u.display_name, ''), u.username),
      'band', u.eng_band, 'test', u.is_test, 'last_seen', m.last_seen) order by u.display_name) from ec_live_members m join ec_users u on u.id = m.user_id where m.session_id = p_id), '[]'),
    'events', coalesce((select json_agg(json_build_object('id', e.id, 'user_id', e.user_id, 'kind', e.kind, 'item', e.item, 'payload', e.payload, 'at', e.created_at) order by e.id)
      from (select * from ec_live_events where session_id = p_id and id > coalesce(p_after, 0) order by id limit 3000) e), '[]'),
    'now', now());
end $$;

-- Student: the open live lesson of their class, if any
create or replace function ec_live_find(p_token uuid) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users;
begin
  u := ec_user_of(p_token);
  if u.role <> 'student' then return null; end if;
  return (select json_build_object('id', s.id, 'code', s.code, 'title', s.title) from ec_live_sessions s
    where s.class_code = u.class_code and s.ended_at is null order by s.created_at desc limit 1);
end $$;

-- Student: join by code (only a lesson of their own class)
create or replace function ec_live_join(p_token uuid, p_code text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users; s ec_live_sessions;
begin
  u := ec_user_of(p_token);
  if u.role <> 'student' then raise exception 'students-only' using errcode = 'P0001'; end if;
  select * into s from ec_live_sessions where code = trim(p_code) and ended_at is null;
  if s.id is null or s.class_code is distinct from u.class_code then raise exception 'no-such-session' using errcode = 'P0001'; end if;
  insert into ec_live_members(session_id, user_id) values (s.id, u.id) on conflict (session_id, user_id) do update set last_seen = now();
  return json_build_object('id', s.id, 'code', s.code, 'title', s.title);
end $$;

-- Student: the shared state if it changed since p_version (state is null when unchanged). Also marks them present.
create or replace function ec_live_get(p_token uuid, p_id uuid, p_version int default 0) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users; s ec_live_sessions;
begin
  u := ec_user_of(p_token);
  select * into s from ec_live_sessions where id = p_id;
  if s.id is null or s.class_code is distinct from u.class_code then raise exception 'no-such-session' using errcode = 'P0001'; end if;
  insert into ec_live_members(session_id, user_id) values (s.id, u.id)
    on conflict (session_id, user_id) do update set last_seen = now() where ec_live_members.last_seen < now() - interval '10 seconds';
  return json_build_object('version', s.version, 'ended', s.ended_at is not null, 'me', u.id,
    'state', case when s.version is distinct from p_version then s.state end);
end $$;

-- Student: an answer, a vote, a mark for a peer… (kind + item + a small payload)
create or replace function ec_live_submit(p_token uuid, p_id uuid, p_kind text, p_item text, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare u ec_users; s ec_live_sessions; n bigint;
begin
  u := ec_user_of(p_token);
  select * into s from ec_live_sessions where id = p_id;
  if s.id is null or s.class_code is distinct from u.class_code then raise exception 'no-such-session' using errcode = 'P0001'; end if;
  if s.ended_at is not null then raise exception 'session-ended' using errcode = 'P0001'; end if;
  if length(coalesce(p_payload, '{}')::text) > 4000 or coalesce(p_kind, '') !~ '^[a-z-]{1,20}$' then raise exception 'bad-answer' using errcode = 'P0001'; end if;
  if (select count(*) from ec_live_events where session_id = p_id and user_id = u.id) >= 1500 then raise exception 'too-many' using errcode = 'P0001'; end if;
  insert into ec_live_members(session_id, user_id) values (s.id, u.id) on conflict do nothing;
  insert into ec_live_events(session_id, user_id, kind, item, payload) values (p_id, u.id, p_kind, left(coalesce(p_item, ''), 80), coalesce(p_payload, '{}')) returning id into n;
  return n;
end $$;

revoke all on function ec_live_owned(uuid, uuid) from public, anon, authenticated;
revoke all on function ec_live_start(uuid, text, text, jsonb), ec_live_mine(uuid), ec_live_set(uuid, uuid, jsonb), ec_live_end(uuid, uuid), ec_live_feed(uuid, uuid, bigint),
  ec_live_find(uuid), ec_live_join(uuid, text), ec_live_get(uuid, uuid, int), ec_live_submit(uuid, uuid, text, text, jsonb) from public;
grant execute on function ec_live_start(uuid, text, text, jsonb), ec_live_mine(uuid), ec_live_set(uuid, uuid, jsonb), ec_live_end(uuid, uuid), ec_live_feed(uuid, uuid, bigint),
  ec_live_find(uuid), ec_live_join(uuid, text), ec_live_get(uuid, uuid, int), ec_live_submit(uuid, uuid, text, text, jsonb) to anon, authenticated;
