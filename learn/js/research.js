// Research data (teacher console › Research, admin only): the step log read the way CMU LearnLab's DataShop reads it.
// Adapted from Checkpoint Quest's js/research.js (same models and thresholds). EcoLogic logs one row per transaction
// (every try, hint request and shown answer), so the rows ARE DataShop transactions; steps are built from them.
// Pure functions, tested in tests/research.test.mjs. Rows come from ec_admin_steps (supabase/schema_research.sql).
//   prepare()    rows -> steps (transactions grouped), problem views, opportunity counts per KC model
//   toDataShop() steps -> DataShop tab-delimited transaction file (import at pslcdatashop.web.cmu.edu)
//   curves()     learning curves per KC (error rate by opportunity) + a DataShop-style category
//   itemStats()  facility and discrimination per item, top wrong answer, versions
//   bkt()        Bayesian Knowledge Tracing per KC (grid-search fit) + each student's mastery
//   afm()        Additive Factors Model (logistic: ability + KC easiness + KC learning rate x opportunity)
export const DEFAULT = 'Default';
// Row order from ec_admin_steps
export const FIELDS = ['anon', 'time', 'session', 'src', 'cls', 'unit', 'activity', 'mode', 'item', 'iv', 'step', 'template', 'kc', 'kcv', 'attempt',
  'outcome', 'score', 'max', 'response', 'diagnosis', 'help', 'band', 'confidence', 'ms', 'level', 'condition', 'test'];

// Help as a number (DataShop's Help Level): 0 none or presentation only, 1 a hint or language help the student asked
// for, 2 a bigger scaffold (steps shown again, writing frame, guided walkthrough, re-teach), 3 the answer shown.
export const HELP = { plain: 0, hint: 1, calc_hint: 1, vi: 1, glossary: 1, audio: 1, steps: 2, frame: 2, guided: 2, reteach: 2, explained: 3 };
export const helpLevel = list => (list || []).reduce((m, h) => Math.max(m, HELP[h] ?? 1), 0);
// Help that means the first try was not done alone
const ASSISTED = h => (HELP[h] ?? 1) > 0;
// Answers faster than this are likely guesses (CF (Fast guess)); a real read of a question takes longer
export const FAST_MS = 2000;

// A history row (answer saved before the step log) of a scenario carries the step in its id: s11-lan-2
const SCEN = /^(s\d\d-[a-z0-9]+)-(\d+|x)$/;
const likeRe = p => (p == null ? null : new RegExp('^' + String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$'));
/** Alternative KC model from its map rows: each Default KC is replaced by the most specific matching row's KCs. */
export function remap(map, { activity, item, kcs }) {
  const rules = (map || []).map(r => ({ ...r, re: [likeRe(r.activity), likeRe(r.item), likeRe(r.from_kc)], n: [r.activity, r.item, r.from_kc].filter(x => x != null).length }));
  const out = new Set();
  for (const k of kcs) {
    let best = null;
    for (const r of rules) if ((!r.re[0] || r.re[0].test(activity)) && (!r.re[1] || r.re[1].test(item)) && (!r.re[2] || r.re[2].test(k)) && (!best || r.n > best.n)) best = r;
    (best ? best.kc : [k]).forEach(x => out.add(x));
  }
  return [...out];
}

/**
 * Rows (arrays) -> steps. Opportunity counts and problem views carry on across pages: pass the same state each call.
 * opts.tag(item, {trap}) tags rows saved without KCs (kcmap.kcFor); opts.models = { name: kcs => kcs | { map } }.
 */
export function prepare(rows, state = { opp: {}, views: {}, lastSession: {}, open: {} }, { tag = () => [], models = {} } = {}) {
  const tx = rows.map(r => { const o = {}; FIELDS.forEach((f, i) => { o[f] = r[i]; }); o.at = Date.parse(o.time); o.help = o.help || []; return o; });
  const steps = [], open = state.open;
  for (const t of tx) {
    let problem = t.item, step = t.step || '';
    if (t.src === 'hist' && t.activity === 'scen') { const m = String(t.item).match(SCEN); if (m) { problem = m[1]; step = m[2]; } }
    const key = [t.anon, t.session, problem, step].join('|');
    let s = open[key];
    if (!s) {
      const kc = t.kc && t.kc.length ? t.kc : tag(t.item, { trap: t.diagnosis });
      s = open[key] = { anon: t.anon, session: t.session, src: t.src, cls: t.cls, unit: t.unit, activity: t.activity, mode: t.mode, problem, step, template: t.template,
        iv: t.iv, kcv: t.kcv, level: t.level, band: t.band, condition: t.condition || '', test: t.test, at: t.at, tx: [], kcs: { [DEFAULT]: kc } };
      for (const [m, f] of Object.entries(models)) s.kcs[m] = typeof f === 'function' ? f(kc, s) : remap(f.map, { activity: s.activity, item: s.problem, kcs: kc });
      steps.push(s);
    }
    s.tx.push(t);
  }
  for (const s of steps) {
    const tries = s.tx.filter(t => t.outcome !== 'hint'), first = tries[0];
    s.answered = !!first;
    // Right first time: the first try is correct, with no hint row before it and no help that counts as assistance
    s.first = !!first && first.outcome === 'correct' && s.tx.indexOf(first) === 0 && !first.help.some(ASSISTED);
    s.hints = s.tx.filter(t => t.outcome === 'hint').length;
    s.input = first ? first.response : null;
    s.firstWrong = first && first.outcome !== 'correct' ? first.response : null;
    s.fast = !!first && Number.isFinite(first.ms) && first.ms < FAST_MS;
    s.confidence = first ? first.confidence : null;
    // Problem view: the how-many-th session in which this student opened this problem
    const pv = state.views[s.anon] || (state.views[s.anon] = {}), ls = state.lastSession, k = s.anon + '|' + s.problem;
    if (ls[k] !== s.session) { pv[s.problem] = (pv[s.problem] || 0) + 1; ls[k] = s.session; }
    s.view = pv[s.problem];
    s.opp = {};
    for (const [model, kcs] of Object.entries(s.kcs)) {
      const o = state.opp[model] || (state.opp[model] = {}), mine = o[s.anon] || (o[s.anon] = {});
      s.opp[model] = kcs.map(kc => (s.answered ? (mine[kc] = (mine[kc] || 0) + 1) : (mine[kc] || 0) + 1));
    }
  }
  return steps;
}

const pad = n => String(n).padStart(2, '0');
export const dsTime = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
const cell = v => (v == null || v === '' ? '' : String(v).replace(/[\t\r\n]+/g, ' '));
const section = u => (/^1\./.test(u) ? 'Section 1' : /^2\./.test(u) ? 'Section 2' : u === 'base' ? 'Baseline' : u || '');
export const outcome = t => (t.outcome === 'hint' ? 'HINT' : t.outcome === 'correct' ? 'CORRECT' : 'INCORRECT');

/** DataShop tab-delimited transaction import: one line per transaction. Several KCs are joined with ~~. */
export function toDataShop(steps, models = [DEFAULT], categoryOf = () => '') {
  const head = ['Anon Student Id', 'Session Id', 'Time', 'Time Zone', 'Duration (sec)', 'Student Response Type', 'Tutor Response Type',
    'Level (Section)', 'Level (Unit)', 'Problem Name', 'Problem View', 'Step Name', 'Attempt At Step', 'Outcome', 'Selection', 'Action', 'Input',
    'Feedback Classification', 'Help Level', 'Total Num Hints', ...models.map(m => `KC (${m})`), ...models.map(m => `KC Category (${m})`),
    ...models.map(m => `Opportunity (${m})`), 'Condition Name', 'Condition Type', 'Class',
    'CF (Activity)', 'CF (Mode)', 'CF (Source)', 'CF (KC version)', 'CF (Item version)', 'CF (Template)', 'CF (Difficulty level)', 'CF (English band)',
    'CF (Help used)', 'CF (Help depth)', 'CF (Confidence)', 'CF (Score)', 'CF (Max score)', 'CF (Fast guess)'];
  const lines = [];
  for (const s of steps) {
    const conds = (s.condition || '').split(',').filter(Boolean).map(c => c.split(':'));
    let tries = 0, hints = 0;
    for (const t of s.tx) {
      const hint = t.outcome === 'hint'; if (hint) hints++; else tries++;
      const step = s.step || 'answer';
      lines.push([s.anon, s.session, dsTime(t.at), 'UTC', Number.isFinite(t.ms) ? (t.ms / 1000).toFixed(1) : '', hint ? 'HINT_REQUEST' : 'ATTEMPT', hint ? 'HINT_MSG' : 'RESULT',
        section(s.unit), s.unit ? 'Unit ' + s.unit : '', s.problem, s.view, step, hint ? tries + 1 : tries, outcome(t),
        step, hint ? 'hint' : 'answer', hint ? '' : t.response ?? '', !hint && t.outcome !== 'correct' ? t.diagnosis || '' : '', hint ? helpLevel(t.help) : '', s.hints,
        ...models.map(m => (s.kcs[m] || []).join('~~')), ...models.map(m => [...new Set((s.kcs[m] || []).map(categoryOf))].join('~~')),
        ...models.map(m => (s.opp[m] || []).join('~~')), conds.map(c => c[0]).join('~~'), conds.map(c => c[1]).join('~~'), s.cls,
        s.activity, s.mode, s.src, t.kcv ?? s.kcv ?? '', s.iv || '', s.template || '', s.level ?? '', t.band ?? '', (t.help || []).join(' '), helpLevel(t.help),
        t.confidence ?? '', t.score ?? '', t.max ?? '', !hint && Number.isFinite(t.ms) && t.ms < FAST_MS ? 1 : ''].map(cell).join('\t'));
    }
  }
  return [head.join('\t'), ...lines].join('\n') + '\n';
}

// Each answered step once per KC it practises in a model: [{ anon, kc, opp, ok, item, problem }]
export function obs(steps, model = DEFAULT) {
  const out = [];
  for (const s of steps) if (s.answered) (s.kcs[model] || []).forEach((k, i) => out.push({ anon: s.anon, kc: k, opp: s.opp[model][i], ok: s.first ? 1 : 0, item: s.problem + '|' + s.step, problem: s.problem }));
  return out;
}

function slope(xs, ys) {
  const n = xs.length; if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  return sxx ? sxy / sxx : 0;
}

/** Learning curves: error rate per opportunity (points with at least minN students) and a DataShop-style category. */
export function curves(steps, model = DEFAULT, { maxOpp = 20, minN = 10 } = {}) {
  const by = {};
  for (const o of obs(steps, model)) {
    const k = by[o.kc] || (by[o.kc] = { kc: o.kc, students: new Set(), steps: 0, pts: {} });
    k.students.add(o.anon); k.steps++;
    if (o.opp <= maxOpp) { const p = k.pts[o.opp] || (k.pts[o.opp] = { opp: o.opp, n: 0, err: 0 }); p.n++; p.err += 1 - o.ok; }
  }
  return Object.values(by).map(k => {
    const curve = Object.values(k.pts).filter(p => p.n >= minN).sort((a, b) => a.opp - b.opp).map(p => ({ opp: p.opp, n: p.n, err: p.err / p.n }));
    const first = curve[0], last = curve[curve.length - 1], sl = slope(curve.map(p => Math.log(p.opp)), curve.map(p => p.err));
    const avg = a => a.reduce((x, p) => x + p.err, 0) / a.length, drop = curve.length >= 3 ? avg(curve.slice(0, 3)) - avg(curve.slice(-3)) : 0;
    let category = 'too little data';
    if (curve.length >= 3) {
      if (first.err < 0.2 && drop < 0.1) category = 'low and flat';
      else if (drop < 0.1) category = 'no learning';
      else if (last.err > 0.4) category = 'still high';
      else category = 'good';
    }
    return { kc: k.kc, students: k.students.size, steps: k.steps, curve, slope: sl, drop, category };
  }).sort((a, b) => b.steps - a.steps);
}

/**
 * Item facility (share right first time) and discrimination (point-biserial against the student's score on
 * everything else); each student's first try counts once. topWrong = the most chosen wrong first answer and its share.
 */
export function itemStats(steps, { minN = 10 } = {}) {
  const tot = {}, first = {};
  for (const s of steps) {
    if (!s.answered) continue;
    const t = tot[s.anon] || (tot[s.anon] = { ok: 0, n: 0 }); t.ok += s.first ? 1 : 0; t.n++;
    const id = s.problem + '|' + s.step, f = first[id] || (first[id] = { id, problem: s.problem, step: s.step, activity: s.activity, kc: (s.kcs[DEFAULT] || []).join(', '), by: {}, logged: 0 });
    if (!(s.anon in f.by)) {
      f.by[s.anon] = s.first ? 1 : 0;
      if (s.input != null) { f.logged++; if (s.firstWrong != null) { const w = f.wrong || (f.wrong = {}); w[s.firstWrong] = (w[s.firstWrong] || 0) + 1; } }
    }
    if (s.iv) (f.vs || (f.vs = new Set())).add(s.iv);
  }
  return Object.values(first).map(f => {
    const pairs = Object.entries(f.by).map(([a, ok]) => { const t = tot[a]; return [ok, t.n > 1 ? (t.ok - ok) / (t.n - 1) : null]; }).filter(p => p[1] != null);
    const n = pairs.length, p = n ? pairs.reduce((a, x) => a + x[0], 0) / n : null;
    let disc = null;
    if (n >= minN && p > 0 && p < 1) {
      const m = pairs.reduce((a, x) => a + x[1], 0) / n, sd = Math.sqrt(pairs.reduce((a, x) => a + (x[1] - m) ** 2, 0) / n);
      const m1 = pairs.filter(x => x[0]).reduce((a, x) => a + x[1], 0) / pairs.filter(x => x[0]).length;
      const m0 = pairs.filter(x => !x[0]).reduce((a, x) => a + x[1], 0) / pairs.filter(x => !x[0]).length;
      disc = sd ? ((m1 - m0) / sd) * Math.sqrt(p * (1 - p)) : null;
    }
    const flag = n < minN ? '' : p > 0.95 ? 'too easy' : p < 0.2 ? 'too hard' : disc != null && disc < -0.1 ? 'check key' : disc != null && disc < 0.2 ? 'weak' : '';
    const top = f.wrong ? Object.entries(f.wrong).sort((a, b) => b[1] - a[1])[0] : null;
    return { id: f.id, problem: f.problem, step: f.step, activity: f.activity, kc: f.kc, n, facility: p, disc, flag,
      topWrong: top && f.logged ? { input: top[0], share: top[1] / f.logged } : null, versions: f.vs ? f.vs.size : 0 };
  }).sort((a, b) => b.n - a.n);
}

// BKT: P(known before), P(learn per step), P(guess), P(slip); grid search; guess <= 0.3 and slip <= 0.2 (identifiable)
const GRID = { L0: [0.1, 0.25, 0.4, 0.55, 0.7, 0.85], T: [0.02, 0.05, 0.1, 0.2, 0.3], G: [0.1, 0.2, 0.3], S: [0.05, 0.1, 0.2] };
function bktRun(seq, { L0, T, G, S }) {
  let L = L0, ll = 0;
  for (const ok of seq) {
    const pc = L * (1 - S) + (1 - L) * G;
    ll += Math.log(ok ? pc : 1 - pc);
    const post = ok ? (L * (1 - S)) / pc : (L * S) / (1 - pc);
    L = post + (1 - post) * T;
  }
  return { ll, L };
}
export function bkt(steps, model = DEFAULT, { minStudents = 5 } = {}) {
  const seqs = {};
  for (const o of obs(steps, model)) { const k = seqs[o.kc] || (seqs[o.kc] = {}); (k[o.anon] || (k[o.anon] = [])).push(o.ok); }
  return Object.entries(seqs).filter(([, by]) => Object.keys(by).length >= minStudents).map(([kc, by]) => {
    let best = null;
    for (const L0 of GRID.L0) for (const T of GRID.T) for (const G of GRID.G) for (const S of GRID.S) {
      const p = { L0, T, G, S }; let ll = 0;
      for (const seq of Object.values(by)) ll += bktRun(seq, p).ll;
      if (!best || ll > best.ll) best = { ...p, ll };
    }
    const mastery = Object.fromEntries(Object.entries(by).map(([a, seq]) => [a, bktRun(seq, best).L]));
    const vals = Object.values(mastery);
    return { kc, students: vals.length, steps: Object.values(by).reduce((a, s) => a + s.length, 0), params: { L0: best.L0, T: best.T, G: best.G, S: best.S },
      ll: best.ll, mastered: vals.filter(v => v >= 0.95).length / vals.length, mastery };
  }).sort((a, b) => b.steps - a.steps);
}

/**
 * AFM: logit P(right) = theta_student + sum over the step's KCs of (beta_kc + gamma_kc x (opportunity - 1)); gradient
 * ascent with a small L2 penalty, gamma >= 0. Fit: log-likelihood, AIC, BIC, RMSE on every 5th step held out.
 */
export function afm(steps, model = DEFAULT, { iters = 300, rate = 0.5, l2 = 0.01 } = {}) {
  const rows = [], S = {}, K = {};
  steps.filter(s => s.answered).forEach((s, i) => {
    const kcs = s.kcs[model] || []; if (!kcs.length) return;
    if (!(s.anon in S)) S[s.anon] = Object.keys(S).length;
    rows.push({ s: S[s.anon], k: kcs.map(k => (k in K ? K[k] : (K[k] = Object.keys(K).length))), o: s.opp[model].map(x => x - 1), y: s.first ? 1 : 0, test: i % 5 === 4 });
  });
  const nS = Object.keys(S).length, nK = Object.keys(K).length, th = new Float64Array(nS), be = new Float64Array(nK), ga = new Float64Array(nK);
  const pOf = r => { let z = th[r.s]; r.k.forEach((k, j) => { z += be[k] + ga[k] * r.o[j]; }); return 1 / (1 + Math.exp(-z)); };
  const train = rows.filter(r => !r.test), nT = Math.max(1, train.length);
  for (let it = 0; it < iters; it++) {
    const gT = new Float64Array(nS), gB = new Float64Array(nK), gG = new Float64Array(nK), cS = new Float64Array(nS), cK = new Float64Array(nK);
    for (const r of train) {
      const e = r.y - pOf(r); gT[r.s] += e; cS[r.s]++;
      r.k.forEach((k, j) => { gB[k] += e; gG[k] += e * r.o[j]; cK[k]++; });
    }
    for (let i = 0; i < nS; i++) th[i] += rate * (gT[i] - l2 * th[i] * cS[i]) / Math.max(1, cS[i]);
    for (let k = 0; k < nK; k++) {
      be[k] += rate * (gB[k] - l2 * be[k] * cK[k]) / Math.max(1, cK[k]);
      ga[k] = Math.max(0, ga[k] + (rate * 0.1 * (gG[k] - l2 * ga[k] * cK[k])) / Math.max(1, cK[k]));
    }
  }
  let ll = 0, se = 0, nTest = 0;
  for (const r of rows) {
    const p = Math.min(1 - 1e-9, Math.max(1e-9, pOf(r)));
    if (r.test) { se += (r.y - p) ** 2; nTest++; } else ll += r.y ? Math.log(p) : Math.log(1 - p);
  }
  const params = nS + 2 * nK, names = Object.keys(K);
  return { model, students: nS, kcs: nK, steps: rows.length, ll, aic: 2 * params - 2 * ll, bic: params * Math.log(nT) - 2 * ll,
    rmse: nTest ? Math.sqrt(se / nTest) : null, kc: names.map((k, i) => ({ kc: k, beta: be[i], gamma: ga[i] })).sort((a, b) => a.beta - b.beta) };
}
