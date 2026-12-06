// Every database call goes through rpc(): Supabase ec_* functions, or a demo store in this browser
// (demo mode: ?demo=1, or no Supabase settings in ../config.js). Demo logins: demo-01 / 1234, teacher / demo.
import { xpTotals } from './engine.js?v=0efe58d1';
const CFG = window.MARKET_CONFIG || {};
const PARAMS = new URLSearchParams(location.search);
export const DEMO = PARAMS.has('demo') || !String(CFG.supabaseUrl || '').trim();
// ?seat=… (demo only) gives a tab its own sign-in, so one browser can be the teacher and several students in a live lesson
const SEAT = DEMO && /^[a-z0-9]{1,8}$/i.test(PARAMS.get('seat') || '') ? ':' + PARAMS.get('seat') : '';
const TKEY = DEMO ? 'ecl:demo:token' + SEAT : 'ecl:token';

export const ERRORS = {
  'wrong-login': 'That username or PIN is not right. Check your login slip.',
  'locked': 'Too many wrong tries. Wait 5 minutes, or ask your teacher.',
  'not-signed-in': 'Please sign in again.',
  'no-such-session': 'There is no live lesson with that code for your class. Check the code on the board.',
  'session-ended': 'This live lesson has ended.',
  'too-many': 'That is a lot of answers! Wait for your teacher.',
  'bad-answer': 'That answer could not be sent. Try again.',
  'teachers-only': 'This page is for teachers.',
  'weak-secret': 'Choose a longer password (at least 8 characters).',
  'class-exists': 'A class with that code already exists.',
  'bad-class-code': 'Class code: 2 to 12 letters or numbers, no spaces.',
  'not-your-class': 'That class belongs to another teacher.',
  'offline': 'No connection. Check the Wi-Fi and try again.'
};
export const errText = e => ERRORS[e && e.message] || (e && e.message) || 'Something went wrong.';

export const token = { get: () => { try { return localStorage.getItem(TKEY); } catch { return null; } },
  set: v => { try { v ? localStorage.setItem(TKEY, v) : localStorage.removeItem(TKEY); } catch { } } };

export async function rpc(fn, args = {}) {
  if (DEMO) {
    const out = await demo(fn, JSON.parse(JSON.stringify(args)));
    if (out && typeof out === 'object' && !Array.isArray(out) && out.error) throw new Error(out.error);
    return out;
  }
  const key = String(CFG.supabaseAnonKey || '');
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
  let r;
  try { r = await fetch(`${String(CFG.supabaseUrl).replace(/\/$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args), signal: ctrl.signal }); }
  catch { throw new Error('offline'); }
  finally { clearTimeout(timer); }
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || 'HTTP ' + r.status);
  if (body && typeof body === 'object' && !Array.isArray(body) && body.error) throw new Error(body.error);
  return body;
}

// AI marking of a written answer by the "ecl-grade" Edge Function. Returns { ok, hits, other, feedback, next },
// or null on any problem (not deployed, no key, daily limit, slow), so the keyword mark stands.
// Demo mode has no AI; ?demo=1&aidemo=1 imitates it (it agrees with the keywords) so the screens can be tried.
export async function aiMark(q) {
  if (DEMO) {
    if (!PARAMS.has('aidemo')) return null;
    await new Promise(r => setTimeout(r, 400));
    const d = db(), u = d.users.find(x => x.id === d.tokens[token.get()]);
    const out = { ok: !!q.keyword_ok, hits: q.keyword_hits || [], feedback: q.keyword_ok ? 'Well done: your answer makes the points.' : 'Good start. Explain your idea in one more step.', next: q.keyword_ok ? 'Your links between the points made it strong.' : 'Add the missing step and link it with “so”.' };
    (d.ai = d.ai || []).push({ id: d.ai.length + 1, user_id: u && u.id, username: u && u.username, display_name: u && u.display_name, is_test: !!(u && u.is_test), unit: q.unit, item: q.item, band: q.band,
      question: q.question, answer: q.answer, ok: out.ok, hits: out.hits, need: q.need, keyword_ok: q.keyword_ok, feedback: out.feedback, model: 'demo', overruled: false, created_at: new Date().toISOString() });
    save(d); return out;
  }
  const t = token.get(); if (!t) return null;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const res = await fetch(`${String(CFG.supabaseUrl).replace(/\/$/, '')}/functions/v1/ecl-grade`, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', apikey: String(CFG.supabaseAnonKey || '') },
      body: JSON.stringify({ token: t, ...q, keyword_hits: undefined })
    });
    const body = await res.json().catch(() => null);
    return res.ok && body && typeof body.ok === 'boolean' && Array.isArray(body.hits) ? body : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

// ---------- demo store (same behaviour as the SQL functions, kept in localStorage) ----------
const DKEY = 'ecl:demo:db';
function db() {
  let d; try { d = JSON.parse(localStorage.getItem(DKEY)); } catch { }
  if (!d) {
    d = { users: [{ id: 't1', username: 'teacher', role: 'teacher', secret: 'demo', display_name: 'Demo Teacher', full_name: 'Demo Teacher', is_admin: true }],
      classes: [{ code: 'demo', name: 'Demo class', teacher_id: 't1', open_units: ['1.1', '1.2', '1.3', '1.4', '2.4', '2.5'], board: true, vi_a1: true }], tokens: {}, attempts: [], seq: 1, s1: true };
    ['An', 'Tony', 'Mia'].forEach((n, i) => d.users.push({ id: 's' + (i + 1), username: 'demo-0' + (i + 1), role: 'student', class_code: 'demo', secret: '1234', display_name: n, full_name: 'Demo ' + n }));
  }
  if (!d.s1) { d.s1 = true; d.classes.forEach(c => { c.open_units = [...new Set(['1.1', '1.2', '1.3', '1.4', ...(c.open_units || [])])]; if (c.vi_a1 == null) c.vi_a1 = true; }); }
  return d;
}
const save = d => { try { localStorage.setItem(DKEY, JSON.stringify(d)); } catch { } };
const pin = () => String(1000 + Math.floor(Math.random() * 9000));
function demo(fn, a) {
  const d = db(), now = new Date().toISOString();
  const me = () => { const id = d.tokens[a.p_token]; const u = d.users.find(x => x.id === id); if (!u) throw new Error('not-signed-in'); u.last_seen = now; return u; };
  const teacher = () => { const u = me(); if (u.role !== 'teacher') throw new Error('teachers-only'); return u; };
  const cls = code => { const c = d.classes.find(x => x.code === String(code).toLowerCase()); if (!c) throw new Error('no-such-class'); return c; };
  const prof = u => ({ role: u.role, username: u.username, display_name: u.display_name, full_name: u.full_name, class_code: u.class_code || null, must_change: !!u.must_change, is_admin: !!u.is_admin, open_units: (d.classes.find(c => c.code === u.class_code) || {}).open_units || [], eng_band: u.eng_band ?? null, vi_a1: (d.classes.find(c => c.code === u.class_code) || {}).vi_a1 !== false });
  const addPeople = (c, people) => {
    let n = Math.max(0, ...d.users.filter(u => u.class_code === c.code && u.role === 'student').map(u => +u.username.split('-').pop() || 0));
    return people.map(p => { n++; const u = { id: 'u' + Date.now() + n, username: c.code + '-' + String(n).padStart(2, '0'), role: 'student', class_code: c.code, secret: pin(), full_name: p.full_name || '', display_name: p.display_name || p.full_name };
      d.users.push(u); return { username: u.username, full_name: u.full_name, display_name: u.display_name, pin: u.secret }; });
  };
  let out;
  switch (fn) {
    case 'ec_login': { const u = d.users.find(x => x.username === String(a.p_username).trim().toLowerCase()); if (!u || u.secret !== a.p_secret) return { error: 'wrong-login' };
      const t = 'tok' + Math.random().toString(36).slice(2); d.tokens[t] = u.id; u.last_seen = now; out = { token: t, ...prof(u) }; break; }
    case 'ec_me': out = prof(me()); break;
    case 'ec_logout': delete d.tokens[a.p_token]; out = null; break;
    case 'ec_set_secret': { const u = me(); if (u.secret !== a.p_old) throw new Error('wrong-login'); u.secret = a.p_new; u.must_change = false; out = null; break; }
    case 'ec_save_attempt': { const u = me(); if (u.role !== 'student') return null;
      const at = { id: d.seq++, user_id: u.id, class_code: u.class_code, unit: a.p_unit, activity: a.p_activity, level_start: a.p_level_start, level_end: a.p_level_end, score: a.p_score, max_score: a.p_max, seconds: a.p_seconds, answers: a.p_answers, created_at: now };
      d.attempts.push(at); out = at.id; break; }
    case 'ec_log_steps': { const u = me(); if (u.role !== 'student') return 0; d.steps = d.steps || [];
      const rows = Array.isArray(a.p_rows) ? a.p_rows.slice(0, 100) : [], ok = ['correct', 'incorrect', 'hint', 'partial', 'skip'];
      const kept = rows.filter(r => r && r.item_id && ok.includes(r.outcome)).map(r => ({ ...r, user_id: u.id, class_code: u.class_code, created_at: now }));
      d.steps.push(...kept); if (d.steps.length > 5000) d.steps = d.steps.slice(-5000); out = kept.length; break; }
    case 'ec_t_steps': { teacher(); const c = cls(a.p_code); out = (d.steps || []).filter(s => s.class_code === c.code).slice().reverse(); break; }
    // ---- live lessons (supabase/schema_live.sql) ----
    case 'ec_live_start': { const t = teacher(), c = cls(a.p_code); const L = d.live || (d.live = { s: [], m: [], e: [], n: 0 });
      L.s.forEach(x => { if (x.class_code === c.code && !x.ended_at) x.ended_at = now; });
      let k; do k = String(Math.floor(Math.random() * 1e6)).padStart(6, '0'); while (L.s.some(x => x.code === k && !x.ended_at));
      const x = { id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), code: k, class_code: c.code, teacher_id: t.id, title: a.p_title || '', state: a.p_state || {}, version: 1, created_at: now, ended_at: null };
      L.s.push(x); out = { id: x.id, code: x.code, class_code: x.class_code, version: 1 }; break; }
    case 'ec_live_mine': { const t = teacher(); out = ((d.live || {}).s || []).filter(x => x.teacher_id === t.id && !x.ended_at).reverse(); break; }
    case 'ec_live_set': case 'ec_live_end': case 'ec_live_feed': {
      const t = teacher(), x = ((d.live || {}).s || []).find(y => y.id === a.p_id); if (!x) throw new Error('no-such-session'); if (x.teacher_id !== t.id) throw new Error('not-your-class');
      if (fn === 'ec_live_set') { if (x.ended_at) throw new Error('session-ended'); x.state = a.p_state || {}; out = ++x.version; }
      else if (fn === 'ec_live_end') { x.ended_at = x.ended_at || now; out = null; }
      else out = { members: d.live.m.filter(m => m.session_id === x.id).map(m => { const u = d.users.find(v => v.id === m.user_id) || {}; return { user_id: m.user_id, name: u.display_name || u.username, band: u.eng_band ?? null, test: !!u.is_test, last_seen: m.last_seen }; }),
        events: d.live.e.filter(e => e.session_id === x.id && e.id > (a.p_after || 0)), now };
      break; }
    case 'ec_live_find': { const u = me(); const x = u.role === 'student' && ((d.live || {}).s || []).filter(y => y.class_code === u.class_code && !y.ended_at).pop(); out = x ? { id: x.id, code: x.code, title: x.title } : null; break; }
    case 'ec_live_join': case 'ec_live_get': case 'ec_live_submit': {
      const u = me(); if (u.role !== 'student') throw new Error('students-only'); const L = d.live || (d.live = { s: [], m: [], e: [], n: 0 });
      const x = fn === 'ec_live_join' ? L.s.find(y => y.code === String(a.p_code || '').trim() && !y.ended_at) : L.s.find(y => y.id === a.p_id);
      if (!x || x.class_code !== u.class_code) throw new Error('no-such-session');
      let m = L.m.find(y => y.session_id === x.id && y.user_id === u.id); if (!m) L.m.push(m = { session_id: x.id, user_id: u.id, joined_at: now, last_seen: now }); else m.last_seen = now;
      if (fn === 'ec_live_join') out = { id: x.id, code: x.code, title: x.title };
      else if (fn === 'ec_live_get') out = { version: x.version, ended: !!x.ended_at, me: u.id, state: x.version !== a.p_version ? x.state : null };
      else { if (x.ended_at) throw new Error('session-ended'); if (JSON.stringify(a.p_payload || {}).length > 4000 || !/^[a-z-]{1,20}$/.test(a.p_kind || '')) throw new Error('bad-answer');
        const e = { id: ++L.n, session_id: x.id, user_id: u.id, kind: a.p_kind, item: String(a.p_item || '').slice(0, 80), payload: a.p_payload || {}, at: now }; L.e.push(e); out = e.id; }
      break; }
    case 'ec_my_condition': { me(); out = ''; break; }
    case 'ec_admin_kc_models': { const t = teacher(); if (!t.is_admin) throw new Error('admins-only');
      out = [{ id: 'coarse', name: 'One skill per unit', note: 'Built in: each step tagged with its syllabus unit.', map: [] }]; break; }
    case 'ec_admin_steps': { const t = teacher(); if (!t.is_admin) throw new Error('admins-only');
      // The same rows as the SQL function: logged steps, plus earlier answers before each student's first logged step of that activity
      const anonOf = id => 'S' + [...String(id)].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261).toString(16).padStart(12, '0').slice(0, 12);
      const studs = d.users.filter(u => u.role === 'student' && (a.p_test || !u.is_test)).map(u => ({ u, anon: anonOf(u.id) }))
        .filter(x => x.anon > (a.p_after || '')).sort((x, y) => (x.anon < y.anon ? -1 : 1)), lim = Math.max(1, Math.min(a.p_students || 25, 100)), pick = studs.slice(0, lim);
      const rows = [];
      for (const { u, anon } of pick) {
        const logs = (d.steps || []).filter(s => s.user_id === u.id), first = {};
        logs.forEach(s => { const tt = s.client_t || s.created_at; if (!first[s.activity] || tt < first[s.activity]) first[s.activity] = tt; });
        logs.forEach((s, i) => rows.push({ anon, t: s.client_t || s.created_at, o: i, r: [anon, s.client_t || s.created_at, s.session_id, 'log', s.class_code, s.unit, s.activity, s.mode || 'practice', s.item_id,
          s.item_version || '', s.step || '', s.template || null, s.kc || [], s.kc_version ?? null, s.attempt || 1, s.outcome, s.score ?? null, s.max_score ?? null, s.response ?? null,
          s.diagnosis ?? null, s.help || [], s.band ?? null, s.confidence ?? null, s.duration_ms ?? null, s.level ?? null, s.condition || '', !!u.is_test] }));
        d.attempts.filter(x => x.user_id === u.id).forEach(x => {
          const act = String(x.activity).startsWith('sc-') ? 'scen' : x.activity, list = (x.answers || []).filter(e => e && e.first_try !== undefined && e.id && e.id !== 'meta');
          if (first[act] && x.created_at >= first[act]) return;
          list.forEach((e, k) => { const tt = new Date(Date.parse(x.created_at) - (list.length - 1 - k) * 1000).toISOString();
            rows.push({ anon, t: tt, o: 1e6 + x.id * 1000 + k, r: [anon, tt, 'a' + x.id, 'hist', x.class_code, x.unit, act,
              ['p1a', 'p1b', 'p2a', 'p2b'].includes(act) ? 'exam' : act === 'check' || act === 'baseline' ? 'checkpoint' : act === 'review' ? 'review' : 'practice',
              e.id, '', '', x.activity, [], null, 1, e.first_try ? 'correct' : e.score > 0 ? 'partial' : 'incorrect', e.score ?? null, e.marks ?? null,
              e.pick ?? e.text ?? null, e.trap ?? null, e.revealed ? ['explained'] : e.hinted ? ['hint'] : [], null, null, null, e.level ?? null, '', !!u.is_test] }); });
        });
      }
      rows.sort((x, y) => (x.anon < y.anon ? -1 : x.anon > y.anon ? 1 : x.t < y.t ? -1 : x.t > y.t ? 1 : x.o - y.o));
      out = { rows: rows.map(x => x.r), next: pick.length === lim ? pick[pick.length - 1].anon : null }; break; }
    case 'ec_history': { const u = me(); out = d.attempts.filter(x => x.user_id === u.id); break; }
    case 'ec_t_classes': { const t = teacher(); out = d.classes.filter(c => c.teacher_id === t.id || t.is_admin).map(c => ({ ...c, vi_a1: c.vi_a1 !== false, students: d.users.filter(u => u.class_code === c.code && u.role === 'student').length })); break; }
    case 'ec_t_add_class': { const t = teacher(), code = String(a.p_code).trim().toLowerCase(); if (!/^[a-z0-9]{2,12}$/.test(code)) throw new Error('bad-class-code'); if (d.classes.some(c => c.code === code)) throw new Error('class-exists');
      const c = { code, name: a.p_name || '', teacher_id: t.id, open_units: ['2.5'] }; d.classes.push(c); out = addPeople(c, a.p_people || []); break; }
    case 'ec_t_add_students': teacher(); out = addPeople(cls(a.p_code), a.p_people || []); break;
    case 'ec_t_class': { teacher(); const c = cls(a.p_code), st = d.users.filter(u => u.class_code === c.code && u.role === 'student');
      out = { code: c.code, name: c.name, open_units: c.open_units, vi_a1: c.vi_a1 !== false, students: st.map(u => ({ id: u.id, username: u.username, full_name: u.full_name, display_name: u.display_name, last_seen: u.last_seen || null, locked: false, eng_band: u.eng_band ?? null, is_test: !!u.is_test })),
        attempts: d.attempts.filter(x => st.some(u => u.id === x.user_id)) }; break; }
    case 'ec_t_ai_log': { teacher(); const c = cls(a.p_code), ids = new Set(d.users.filter(u => u.class_code === c.code).map(u => u.id));
      out = (d.ai || []).filter(x => ids.has(x.user_id)).slice().reverse(); break; }
    case 'ec_t_ai_flag': { teacher(); const x = (d.ai || []).find(r => r.id === +a.p_id); if (x) x.overruled = !!a.p_overruled; out = null; break; }
    case 'ec_t_set_band': { teacher(); const u = d.users.find(x => x.id === a.p_user); if (u) u.eng_band = a.p_band == null ? null : +a.p_band; out = null; break; }
    case 'ec_t_set_vi': teacher(); cls(a.p_code).vi_a1 = !!a.p_on; out = null; break;
    case 'ec_t_add_test': { teacher(); const c = cls(a.p_code), b = Math.max(0, Math.min(3, +a.p_band || 0)), lv = ['A1', 'A2', 'B1', 'B2'][b], un = `${c.code}-test-${lv.toLowerCase()}`;
      let u = d.users.find(x => x.username === un);
      if (!u) { u = { id: 's' + (++d.seq) + 't', username: un, role: 'student', class_code: c.code, display_name: 'Test ' + lv, full_name: `Test account (${lv})`, is_test: true }; d.users.push(u); }
      d.attempts = d.attempts.filter(x => x.user_id !== u.id); u.secret = pin(); u.eng_band = b; out = { username: un, pin: u.secret, level: lv }; break; }
    case 'ec_t_set_units': teacher(); cls(a.p_code).open_units = a.p_units || []; out = null; break;
    case 'ec_t_reset_pin': { teacher(); const u = d.users.find(x => x.id === a.p_user); u.secret = pin(); out = u.secret; break; }
    case 'ec_t_new_pins': { teacher(); const c = cls(a.p_code); out = d.users.filter(u => u.class_code === c.code && u.role === 'student' && !u.is_test).map(u => { u.secret = pin(); return { username: u.username, full_name: u.full_name, display_name: u.display_name, pin: u.secret }; }); break; }
    case 'ec_t_rename': { teacher(); const u = d.users.find(x => x.id === a.p_user); if (u && a.p_display.trim()) u.display_name = a.p_display.trim(); out = null; break; }
    case 'ec_t_remove_student': { teacher(); d.users = d.users.filter(x => x.id !== a.p_user); d.attempts = d.attempts.filter(x => x.user_id !== a.p_user); out = null; break; }
    case 'ec_board': { const u = me(), c = d.classes.find(x => x.code === u.class_code) || {}, on = c.board !== false;
      const rows = d.users.filter(x => x.role === 'student' && x.class_code === u.class_code && (on || x.id === u.id) && (!x.is_test || x.id === u.id))
        .map(x => ({ name: x.display_name, ...(({ total, week }) => ({ xp: total, week }))(xpTotals(d.attempts.filter(t => t.user_id === x.id))), me: x.id === u.id }))
        .sort((a, b) => b.week - a.week || b.xp - a.xp || a.name.localeCompare(b.name));
      out = { on, rows }; break; }
    case 'ec_t_set_board': teacher(); cls(a.p_code).board = a.p_on !== false; out = null; break;
    default: throw new Error('unknown ' + fn);
  }
  save(d);
  return Promise.resolve(out);
}
