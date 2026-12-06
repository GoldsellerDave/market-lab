// The step-level event log (learn/docs/DATA-SPEC.md). The browser marks every step instantly; this module only records it.
// Rows wait in a queue (kept in localStorage, so nothing is lost offline or before schema_steps.sql has been run) and go to
// the server in batches of up to 100 through ec_log_steps. Logging never blocks or interrupts the student: every failure
// is silent and the rows are tried again later.
import { rpc, token } from './api.js?v=0efe58d1';
import { KC_VERSION } from './eengine.js?v=0efe58d1';
export { KC_VERSION };

const QKEY = 'ecl:steps:queue', CAP = 1000, BATCH = 100;
const FIELDS = ['session_id', 'client_t', 'unit', 'activity', 'mode', 'item_id', 'item_version', 'step', 'template', 'params', 'kc', 'kc_version', 'attempt',
  'outcome', 'score', 'max_score', 'response', 'diagnosis', 'help', 'band', 'confidence', 'duration_ms', 'level', 'condition'];
const OUTCOMES = ['correct', 'incorrect', 'hint', 'partial', 'skip'];

// FNV-1a hash of an item's content, in base 36: a reworded item gets a new version, so its data are not mixed with the old.
export function hashVersion(obj) {
  const s = typeof obj === 'string' ? obj : JSON.stringify(obj, (k, v) => (typeof v === 'function' ? undefined : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < (s || '').length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
let session = rid();
// One session per sitting of one activity
export function newSession() { session = rid(); return session; }
export const sessionId = () => session;

// Experiment arm for in-class experiments (PILOT.md); empty when no experiment runs. Set by the class settings, never by Claude.
let condition = '';
export function setCondition(c) { condition = String(c || '').slice(0, 40); }
export const conditionOf = () => condition;

const readQ = () => { try { const q = JSON.parse(localStorage.getItem(QKEY) || '[]'); return Array.isArray(q) ? q : []; } catch { return []; } };
let mem = null; // fallback when localStorage is blocked
const getQ = () => mem || readQ();
const putQ = q => { q = q.slice(-CAP); try { localStorage.setItem(QKEY, JSON.stringify(q)); mem = null; } catch { mem = q; } };

// Clean one row to the fields in DATA-SPEC.md. Returns null when it cannot be logged.
export function cleanRow(r) {
  if (!r || !r.item_id || !OUTCOMES.includes(r.outcome)) return null;
  const o = { session_id: session, client_t: new Date().toISOString(), mode: 'practice', attempt: 1, step: '', kc: [], kc_version: KC_VERSION, help: [], condition, ...r };
  if (r.item && !r.item_version) o.item_version = hashVersion(r.item);
  const out = {};
  for (const k of FIELDS) if (o[k] !== undefined && o[k] !== null) out[k] = o[k];
  out.item_id = String(out.item_id).slice(0, 60); out.step = String(out.step ?? '').slice(0, 20);
  out.kc = [...new Set((Array.isArray(out.kc) ? out.kc : [out.kc]).filter(Boolean).map(String))].slice(0, 8);
  out.help = [...new Set((Array.isArray(out.help) ? out.help : [out.help]).filter(Boolean).map(String))].slice(0, 8);
  if (out.response !== undefined) out.response = String(out.response).slice(0, 400);
  if (out.duration_ms !== undefined) out.duration_ms = Math.max(0, Math.min(3600000, Math.round(+out.duration_ms) || 0));
  return out;
}

// Each queued row keeps the sign-in it was logged under, so rows left in the browser when a student signs out are
// never sent under the next student who signs in on the same device. Rows logged while signed out are not kept.
export function logStep(r) {
  const row = cleanRow(r), tok = token.get(); if (!row || !tok) return null;
  putQ([...getQ(), { tok, row }]); schedule();
  return row;
}

let busy = false, timer = null;
function schedule() { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 4000); }

// Older queues held bare rows: they belong to whoever is signed in now
const entry = e => (e && e.row ? e : { tok: token.get(), row: e });
export async function flush() {
  if (busy) return false;
  busy = true;
  try {
    let q = getQ().map(entry);
    while (q.length) {
      const tok = q[0].tok;
      let n = 0; while (n < q.length && n < BATCH && q[n].tok === tok) n++;
      const part = q.slice(0, n);
      if (tok) {
        try { await rpc('ec_log_steps', { p_token: tok, p_rows: part.map(e => e.row) }); }
        catch (e) {
          const m = e && e.message;
          // a refused batch, or a sign-in that has ended: those rows cannot be saved; anything else (offline): try later
          if (m !== 'bad-steps' && m !== 'not-signed-in') return false;
        }
      }
      q = getQ().map(entry).slice(n); putQ(q);
    }
    return true;
  } finally { busy = false; }
}

export const pending = () => getQ().length;

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => flush());
  window.addEventListener('pagehide', () => flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}
