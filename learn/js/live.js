// Live lessons: the shared, pure part of the live-session engine (ROADMAP.md). The teacher's console (tlive.js) folds
// students' events into results with these functions and publishes a state; students' devices (slive.js) render
// the same activities from that state. Everything here is deterministic (seeded), so the console can rebuild a lesson
// from its events after a reload, and every team or student gets the same question on every device.
// Tested in tests/live.test.mjs.
import { CONTENT, TRAPS } from './content.js?v=17bafd7d';
import { SCENARIOS } from './u1s.js?v=17bafd7d';
import { SCENARIOS2 } from './u2s.js?v=17bafd7d';
import { genPed, PED_VOCAB } from './u26.js?v=17bafd7d';
import { PED_SHAPES } from './peddia.js?v=17bafd7d';
import { orderScore } from './bands.js?v=17bafd7d';
import { markNumber, markShort } from './engine.js?v=17bafd7d';
import * as XM from './hunt-xmas.js?v=17bafd7d';

// ---------- seeds ----------
export function seedOf(s) { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
export function rngOf(seed) { let x = (seed >>> 0) || 1; return () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909), (x >>>= 0) / 4294967296)); }
export function shuffleSeeded(a, seed) { const r = rngOf(seed), b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

// ---------- the activities ----------
export const KINDS = {
  quiz: { icon: '⚡', name: 'Live quiz', note: 'Paper 1 questions against the clock, answer bars after each one' },
  poll: { icon: '📊', name: 'Poll', note: 'A quick vote: opinions, confidence, predictions' },
  write: { icon: '✍️', name: 'Everyone writes', note: 'Every student writes a short answer; spotlight one on the screen' },
  ask: { icon: '🎯', name: 'Cold call', note: 'Fair random picker, wait time, no opting out' },
  chain: { icon: '🔗', name: 'Chain building', note: 'Put the links of an economic chain in order' },
  peer: { icon: '🤝', name: 'Peer marking', note: 'Answer a Paper 2 question, then mark a classmate’s answer with the mark scheme' },
  breakout: { icon: '🔐', name: 'Breakout: Night Market Elasticity Escape', note: 'Teams race through five stalls of PED puzzles to open the cash box (2.6)' },
  xmas: { icon: '🎄', name: 'The Grinch’s Christmas Treasure Hunt', note: 'Teams play eight North Pole games (Units 1–2) to find the letters that start Santa’s sleigh', as: 'breakout', hunt: 'xmas' }
};

// ---------- live quiz ----------
export function quizItem(id) {
  for (const [u, C] of Object.entries(CONTENT)) {
    const it = (C.MCQ || []).find(x => x.id === id);
    if (it) return { id, unit: u, stem: it.stem, plain: it.plain, options: it.options.map((o, k) => ({ t: o.t, right: k === 0, trap: o.trap || null })), explain: it.explain };
  }
  return null;
}
/** The order options are shown in (same letters on every device and on the projector) */
export const quizOrder = (id, seed) => shuffleSeeded(quizItem(id).options.map((_, k) => k), seedOf(seed + ':' + id));
export const quizPick = (unit, n, seed) => shuffleSeeded((CONTENT[unit] && CONTENT[unit].MCQ || []).map(x => x.id), seedOf(seed + ':' + unit)).slice(0, n);
/** Points: 500 for a right answer plus up to 500 for speed */
export const quizPoints = (ok, ms, secs) => (ok ? 500 + Math.round(500 * Math.max(0, 1 - ms / (secs * 1000))) : 0);
/** One question's results: each student's first answer counts. counts[k] = choices of option k (original index). */
export function foldQuiz(qid, secs, events) {
  const it = quizItem(qid), by = {}, counts = it.options.map(() => 0);
  for (const e of events) {
    if (e.kind !== 'answer' || e.item !== qid || by[e.user_id]) continue;
    const k = +e.payload.k; if (!(k >= 0 && k < it.options.length)) continue;
    const ok = it.options[k].right, ms = Math.max(0, +e.payload.ms || 0);
    by[e.user_id] = { k, ok, ms, pts: quizPoints(ok, ms, secs) }; counts[k]++;
  }
  const wrong = counts.map((c, k) => [c, k]).filter(([, k]) => !it.options[k].right).sort((a, b) => b[0] - a[0])[0];
  const trap = wrong && wrong[0] ? it.options[wrong[1]].trap : null;
  return { by, counts, n: Object.keys(by).length, right: Object.values(by).filter(x => x.ok).length, trap, trapText: trap && TRAPS[trap] ? `${TRAPS[trap].label}: ${TRAPS[trap].tip}` : null };
}
/** Running totals over several questions: [{ uid, pts, right }] sorted */
export function quizTotals(results) {
  const t = {};
  for (const r of results) for (const [u, x] of Object.entries(r.by)) { const a = t[u] || (t[u] = { uid: u, pts: 0, right: 0 }); a.pts += x.pts; a.right += x.ok ? 1 : 0; }
  return Object.values(t).sort((a, b) => b.pts - a.pts);
}

// ---------- poll and everyone writes ----------
export const POLL_PRESETS = [
  { q: 'How sure are you about calculating PED?', options: ['😟 Not sure', '🙂 Fairly sure', '😎 Sure'] },
  { q: 'Which has the more elastic demand?', options: ['Rice', 'One brand of bubble tea'] },
  { q: 'If petrol prices rise 20%, will people buy a lot less petrol this week?', options: ['Yes, a lot less', 'A little less', 'The same'] },
  { q: 'Ready to move on?', options: ['Yes', 'I need one more example'] }
];
/** Votes: a student's last vote counts. */
export function foldPoll(item, nOptions, events) {
  const last = {};
  for (const e of events) if (e.kind === 'vote' && e.item === item && +e.payload.k >= 0 && +e.payload.k < nOptions) last[e.user_id] = +e.payload.k;
  const counts = Array(nOptions).fill(0); Object.values(last).forEach(k => counts[k]++);
  return { counts, n: Object.keys(last).length, by: last };
}
/** Short written answers: a student's last answer counts. */
export function foldWrite(item, events) {
  const by = {};
  for (const e of events) if (e.kind === 'write' && e.item === item) by[e.user_id] = { text: String(e.payload.text || '').slice(0, 280), id: e.id };
  return { by, n: Object.keys(by).length };
}

// ---------- cold call: a fair random picker ----------
/**
 * Next student to call on. Everyone present is called once before anyone is called again; a student sent "come back to"
 * is called again right after the next student. history = uids picked so far in this round; back = uids to come back to.
 */
export function nextPick(present, history, back, rnd = Math.random) {
  const here = present.filter(Boolean);
  if (!here.length) return null;
  const last = history[history.length - 1];
  const due = back.find(u => here.includes(u) && u !== last);
  if (due) return due;
  let pool = here.filter(u => !history.includes(u));
  if (!pool.length) pool = here.filter(u => u !== last).length ? here.filter(u => u !== last) : here;
  return pool[Math.floor(rnd() * pool.length)];
}

// ---------- chain building ----------
const unbrace = s => String(s).replace(/[{}]/g, '');
/** Chains from the content: Paper 2 model chains and scenario ordering steps */
export const CHAINS = (() => {
  const out = [];
  for (const [u, C] of Object.entries(CONTENT)) for (const q of C.P2 || []) if (q.chain && q.chain.length >= 3 && q.chain.length <= 6)
    out.push({ id: 'p2:' + q.id, unit: u, title: q.q, lines: q.chain.map(unbrace), kcItem: q.id });
  for (const s of [...SCENARIOS, ...SCENARIOS2]) s.steps.forEach((st, k) => { if (st.type === 'order' && st.lines && st.lines.length >= 3)
    out.push({ id: `sc:${s.id}:${k + 1}`, unit: s.unit, title: st.q, lines: st.lines.slice(), kcItem: `${s.id}-${k + 1}` }); });
  return out;
})();
export const chainById = id => CHAINS.find(c => c.id === id) || null;
/** The scrambled order a chain starts in (never already right) */
export function chainStart(chain, seed) {
  let o = shuffleSeeded(chain.lines.map((_, i) => i), seedOf(seed + ':' + chain.id)), n = 0;
  while (o.every((v, i) => v === i) && n++ < 10) o = shuffleSeeded(o, seedOf(seed + n));
  return o;
}
/** Each student's last submitted order and its score; share fully right; the link most often misplaced */
export function foldChain(chain, events) {
  const by = {}, n = chain.lines.length;
  for (const e of events) if (e.kind === 'order' && e.item === chain.id && Array.isArray(e.payload.ord) && e.payload.ord.length === n) by[e.user_id] = { ord: e.payload.ord.map(Number), score: orderScore(e.payload.ord.map(Number), n) };
  const vals = Object.values(by), miss = Array(n).fill(0);
  vals.forEach(v => v.ord.forEach((x, i) => { if (x !== i) miss[x]++; }));
  const worst = miss.indexOf(Math.max(...miss));
  return { by, n: vals.length, full: vals.filter(v => v.score === 1).length, avg: vals.length ? vals.reduce((a, v) => a + v.score, 0) / vals.length : 0,
    hardest: vals.length && miss[worst] ? { link: worst, text: chain.lines[worst], share: miss[worst] / vals.length } : null };
}

// ---------- peer marking ----------
export function peerQuestion(id) {
  for (const [u, C] of Object.entries(CONTENT)) { const q = (C.P2 || []).find(x => x.id === id); if (q) return { ...q, unit: u }; }
  return null;
}
/** Who marks whom: a derangement (nobody marks their own answer), the same for the same seed. */
export function assignPeers(authors, seed) {
  if (authors.length < 2) return {};
  const o = shuffleSeeded(authors.slice().sort(), seedOf(seed));
  return Object.fromEntries(o.map((u, i) => [u, o[(i + 1) % o.length]]));   // marker -> author (a cycle: no one marks themself)
}
/** Answers (last per student), the marks given by peers, and the keyword marking as a check */
export function foldPeer(q, events) {
  const ans = {}, marks = {};
  for (const e of events) {
    if (e.kind === 'peer-answer' && e.item === q.id) ans[e.user_id] = { text: String(e.payload.text || '').slice(0, 1500), id: e.id };
    if (e.kind === 'peer-mark' && e.item === q.id && e.payload.author) {
      const ticks = (e.payload.ticks || []).map(Number).filter(i => i >= 0 && i < q.groups.length);
      marks[e.payload.author] = { by: e.user_id, ticks, marks: Math.min(q.marks, ticks.length), comment: String(e.payload.comment || '').slice(0, 200) };
    }
  }
  for (const [u, a] of Object.entries(ans)) { const m = markShort(a.text, q.groups, q.need); a.auto = Math.min(q.marks, m.score); }
  return { ans, marks };
}

// ---------- breakout: Night Market Elasticity Escape (2.6) ----------
export const TEAM_NAMES = [['🦁', 'Lions'], ['🐉', 'Dragons'], ['🐯', 'Tigers'], ['🦅', 'Eagles'], ['🐬', 'Dolphins'], ['🐼', 'Pandas']];
export const STATIONS = [
  { id: 'words', icon: '🍜', stall: 'Phở stall', task: 'Match each key word to its meaning.', c: '#e5484d' },
  { id: 'calc', icon: '🧋', stall: 'Bubble tea stall', task: 'Calculate the price elasticity of demand.', c: '#8e4ec6' },
  { id: 'curve', icon: '🥭', stall: 'Fruit stall', task: 'Which demand curve fits the story?', c: '#f76b15' },
  { id: 'revenue', icon: '💰', stall: 'Cash desk', task: 'What happens to total revenue?', c: '#2b9a66' },
  { id: 'order', icon: '🛵', stall: 'Delivery stall', task: 'Order the goods from most inelastic to most elastic demand.', c: '#0090ff' }
];
export const FEES = { solve: 10, wrong: 2, hint: 3, floor: 2, vaultWrong: 2, rank: [15, 10, 5] };
const CURVE_STORIES = [
  ['A hospital patient must buy the same amount of a life-saving medicine, whatever its price.', 'pi'],
  ['There are 100 identical rice sellers in a market. If one seller raises her price even a little, she sells nothing at all.', 'pe'],
  ['When the price of petrol rises, drivers this week buy only a little less: they still need to get to work.', 'in'],
  ['A street has ten bubble tea shops. When one shop raises its price, many customers walk to the next shop.', 'el'],
  ['When a seller changes his price, people’s total spending on his goods stays exactly the same.', 'un'],
  ['Families buy almost the same amount of salt when its price doubles: it is cheap and they need it.', 'in'],
  ['Cinema tickets: when the price rises, many people stay at home and watch films online instead.', 'el']
];
export const CURVE_KEYS = ['pi', 'in', 'un', 'el', 'pe'];
export const curveName = k => (k === 'pe' ? 'Perfectly elastic' : PED_SHAPES[k][0]);
const REV_GOODS = [['rice', -0.3], ['petrol', -0.2], ['electricity', -0.1], ['concert tickets', -1.8], ['one brand of chocolate', -2.5], ['restaurant meals', -1.5], ['school notebooks', -1]];
const ORDER_SETS = [
  ['Salt', 'Petrol (this week)', 'Cinema tickets', 'One brand of bubble tea'],
  ['Insulin for a diabetic patient', 'Rice', 'Restaurant meals', 'One brand of bottled water'],
  ['Electricity', 'Bus fares to school', 'New sneakers', 'One stall’s phở in a street of ten phở stalls']
];
export const HINTS = {
  words: 'Elastic = a BIG reaction to a price change; inelastic = a small one. Unitary = the same % change.',
  calc: 'Find % change in price and % change in quantity: (new − old) ÷ old × 100. Then PED = % change in Qd ÷ % change in price.',
  curve: 'Vertical = no reaction at all (PED 0). Horizontal = any price rise loses every customer. Steep = inelastic, flat = elastic.',
  revenue: 'Inelastic: price and total revenue move the SAME way. Elastic: they move in OPPOSITE ways. Unitary: revenue stays the same.',
  order: 'Necessities with no substitutes are the most inelastic; one brand among many close substitutes is the most elastic.'
};
export const stationSeed = (actSeed, team, i) => seedOf(`${actSeed}:${team}:${i}`);
/** The question a team gets at station i (the same on every device) */
export function stationQ(i, seed) {
  const id = STATIONS[i].id, r = rngOf(seed);
  if (id === 'words') { const pick = shuffleSeeded(PED_VOCAB, seed).slice(0, 4); return { id, words: pick.map(v => v.w), defs: shuffleSeeded(pick.map(v => v.d), seed + 1), key: Object.fromEntries(pick.map(v => [v.w, v.d])), kc: [...new Set(pick.map(v => v.kc))] }; }
  if (id === 'calc') { const it = genPed('ped-raw', seed % 2147483647); const st = it.steps[it.steps.length - 2] || it.steps[2]; const ped = it.steps.find(s => s.type === 'number' && s.unit === '') || st;
    return { id, lines: it.lines, table: it.table ? { P0: it.P0, P1: it.P1, Q0: it.Q0, Q1: it.Q1, unit: it.unit } : null, good: it.good, answer: ped.answer, tol: Math.max(ped.tol || 0, 0.05), kc: ['pct-change', 'ped-calc'] }; }
  if (id === 'curve') { const [story, key] = CURVE_STORIES[Math.floor(r() * CURVE_STORIES.length)]; return { id, story, options: CURVE_KEYS.map(k => [k, curveName(k)]), answer: key, kc: ['ped-curves'] }; }
  if (id === 'revenue') {
    const [good, e] = REV_GOODS[Math.floor(r() * REV_GOODS.length)], up = r() < 0.5, pct = [10, 20, 5][Math.floor(r() * 3)];
    const answer = e === -1 ? 'same' : (Math.abs(e) < 1) === up ? 'rise' : 'fall';
    return { id, good, ped: e, up, pct, options: [['rise', 'It rises'], ['fall', 'It falls'], ['same', 'It stays the same']], answer, kc: ['ped-revenue'] };
  }
  const set = ORDER_SETS[Math.floor(r() * ORDER_SETS.length)];
  let start = shuffleSeeded(set.map((_, k) => k), seed); if (start.every((v, k) => v === k)) start = start.slice().reverse();
  return { id: 'order', items: set, start, kc: ['ped-det'] };
}
// ---------- hunts: the same breakout engine with different stations, games and final lock ----------
export const HUNTS = {
  ped: { id: 'ped', icon: '🔐', title: 'Night Market Elasticity Escape', short: 'Night Market Escape', theme: 'nm', teams: null, stations: STATIONS,
    final: { icon: '🔐', stall: 'Cash box', c: '#c9a227', lock: '🔒', open: '🔓', verb: 'opened the cash box', kind: 'digits' }, champions: 'Night Market champions',
    story: 'The market manager locked the cash box! Solve a puzzle at each of five stalls to collect the five digits of the code.', place: 'stall',
    q: (i, seed) => stationQ(i, seed), check: (q, a) => checkStation(q, a), hint: q => HINTS[q.id], unit: () => '2.6',
    code: (seed, t) => vaultCode(seed, t).split(''), finalOk: (c, seed, t) => String(c || '').replace(/\D/g, '') === vaultCode(seed, t) },
  xmas: { id: 'xmas', icon: '🎄', title: 'The Grinch’s Christmas Treasure Hunt', short: 'Christmas Treasure Hunt', theme: 'xm', teams: XM.XMAS_TEAMS, stations: XM.XMAS_STATIONS,
    final: XM.XMAS_FINAL, champions: 'North Pole champions', story: XM.XMAS_STORY, place: 'place',
    q: XM.xmasQ, check: XM.xmasCheck, hint: q => q.hint, unit: q => q.unit, code: XM.xmasLetters, finalOk: XM.xmasFinalOk, clue: (seed, t) => XM.magicOf(seed, t)[1] }
};
export const huntOf = a => HUNTS[(a && a.hunt) || 'ped'] || HUNTS.ped;
/** The chip label of an activity: [icon, name] (a breakout shows its hunt) */
export const actLabel = a => (a && a.kind === 'breakout' ? [huntOf(a).icon, huntOf(a).title] : [KINDS[a.kind].icon, KINDS[a.kind].name]);
export const teamName = (a, t) => (huntOf(a).teams || TEAM_NAMES)[t];
/** Is a team's answer right? */
export function checkStation(q, a) {
  if (!q || a == null) return false;
  if (q.id === 'words') return q.words.every(w => a[w] === q.key[w]);
  if (q.id === 'calc') return markNumber(String(a), q.answer, q.tol).ok || markNumber(String(a), -q.answer, q.tol).ok;
  if (q.id === 'curve' || q.id === 'revenue') return a === q.answer;
  if (q.id === 'order') return Array.isArray(a) && a.length === q.items.length && a.every((v, k) => +v === k);
  return false;
}
/** The cash-box code: one digit per stall, per team */
export const vaultCode = (actSeed, team) => STATIONS.map((_, i) => String(seedOf(`${actSeed}:${team}:digit:${i}`) % 10)).join('');
/**
 * Every team's progress from the events, in event order. teamOf(uid, eventId) gives a student's team when that event
 * was sent (a student moved mid-race leaves their earlier answers with their old team). Only answers to a team's
 * current stall count; the first right one opens the next stall (and shows that stall's digit).
 */
export function foldBreakout(act, events, teamOf) {
  const teams = {}, H = huntOf(act), N = H.stations.length;
  for (let t = 0; t < act.teams; t++) teams[t] = { stage: 0, digits: [], wrong: {}, hints: [], score: 0, done: null, vaultWrong: 0, solvedAt: {} };
  let finished = 0;
  for (const e of events) {
    if (!['bo-answer', 'bo-hint', 'bo-vault'].includes(e.kind)) continue;
    const t = teamOf(e.user_id, e.id); if (t == null || !teams[t]) continue;
    const T = teams[t]; if (T.done) continue;
    const i = +e.item;
    if (e.kind === 'bo-hint') { if (i === T.stage && !T.hints.includes(i)) T.hints.push(i); continue; }
    if (e.kind === 'bo-vault') {
      if (T.stage < N) continue;
      if (H.finalOk(e.payload.code, act.seed, t)) { T.done = e.at || e.id; T.rank = ++finished; T.score += FEES.rank[T.rank - 1] || 0; }
      else T.vaultWrong++;
      continue;
    }
    if (i !== T.stage || T.stage >= N) continue;
    const q = H.q(i, stationSeed(act.seed, t, i));
    if (H.check(q, e.payload.a)) {
      // a game's own slips (wrong taps, extra tries) cost like wrong answers, at most 3
      const miss = Math.min(3, Math.max(0, +((e.payload.a || {}).miss) || 0)), w = (T.wrong[i] || 0) + miss, h = T.hints.includes(i) ? 1 : 0;
      T.score += Math.max(FEES.floor, FEES.solve - FEES.wrong * w - FEES.hint * h);
      T.digits.push(H.code(act.seed, t)[i]); T.solvedAt[i] = e.at || e.id; T.stage++;
    } else T.wrong[i] = (T.wrong[i] || 0) + 1;
  }
  for (const T of Object.values(teams)) T.score = Math.max(0, T.score - FEES.vaultWrong * T.vaultWrong);
  return teams;
}
/** Teams of similar size with English levels mixed (students sorted by band, dealt round the teams) */
export function makeTeams(members, n, seed) {
  const list = shuffleSeeded(members.slice().sort((a, b) => String(a.user_id).localeCompare(String(b.user_id))), seedOf(seed))
    .sort((a, b) => (b.band ?? -1) - (a.band ?? -1));
  const out = {}; list.forEach((m, i) => { const round = Math.floor(i / n), k = i % n; out[m.user_id] = round % 2 ? n - 1 - k : k; });
  return out;
}

/**
 * "Students choose" teams: each student's latest card tap (bo-team events) for teams 0..n-1, then the teacher's moves on
 * top (a moved student stays where the teacher put them; -1 = taken out of every team).
 */
export function chosenTeams(events, n, moved = {}) {
  const out = {};
  for (const e of events) if (e.kind === 'bo-team') { const t = +(e.payload || {}).t; if (Number.isInteger(t) && t >= 0 && t < n) out[e.user_id] = t; }
  for (const [u, t] of Object.entries(moved || {})) { if (t < 0) delete out[u]; else out[u] = t; }
  return out;
}
/** A student's team when event `id` was sent: their team at the start (base), changed by the teacher's moves before it */
export function teamAt(a, teams, u, id) {
  let t = a.base && u in a.base ? a.base[u] : teams[u];
  for (const m of a.moves || []) if (m.u === u && m.at < id) t = m.t;
  return t;
}
/** Solo breakout: every student is their own lane (own numbers, own code), in a random order */
export function soloTeams(members, seed) {
  return Object.fromEntries(shuffleSeeded(members.map(m => m.user_id).sort(), seedOf(seed)).map((u, i) => [u, i]));
}
/** Students who arrive after the teams are made: in solo each gets a new lane, otherwise they join the smallest team */
export function addArrivals(teams, nTeams, uids, solo) {
  const out = { ...teams }; let n = nTeams;
  for (const u of uids) {
    if (u in out) continue;
    if (solo) { out[u] = n++; continue; }
    const size = Array(n).fill(0); Object.values(out).forEach(t => size[t]++);
    out[u] = size.indexOf(Math.min(...size));
  }
  return { teams: out, n };
}
/** A lane's icon and name: the team, or in solo the student's first name */
export const AVATARS = ['🐱', '🐶', '🦊', '🐸', '🐵', '🐰', '🐨', '🐷', '🐮', '🐔', '🦄', '🐙', '🐢', '🦉', '🐹', '🐧', '🦋', '🐞'];
export const laneLabel = (a, t) => (a.solo ? [AVATARS[t % AVATARS.length], ((a.who || {})[t] || [])[0] || 'Student'] : teamName(a, t));
/** Final standings for the podium: lanes in race order with name, icon and points */
export const standings = (a) => raceOrder(a).map(t => { const [icon, name] = laneLabel(a, t), p = (a.prog || {})[t] || {}; return { t, icon, name, pts: p.score || 0, done: !!p.done, stage: p.stage || 0 }; });
/** Lanes in race order: escaped first (by place), then furthest stall, then points */
export const raceOrder = (a) => Array.from({ length: a.teams }, (_, t) => t).sort((x, y) => {
  const p = (a.prog || {})[x] || {}, q = (a.prog || {})[y] || {};
  return (q.done ? 1 : 0) - (p.done ? 1 : 0) || (p.rank || 99) - (q.rank || 99) || (q.stage || 0) - (p.stage || 0) || (q.score || 0) - (p.score || 0);
});
