// The Grinch's Christmas Treasure Hunt: every stage is solvable and checked, for many seeds and teams.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as LV from '../js/live.js';
import * as XM from '../js/hunt-xmas.js';
import { EBLOCKS } from '../js/eengine.js';

const H = LV.HUNTS.xmas;
export const solve = q => ({
  ppc: { k: q.want, oc: q.oc }, drop: { sorted: q.items?.map(x => x.k) }, riddle: { words: q.words?.map(w => w.w) }, price: { p: q.eq },
  shift: { curve: q.curve, dir: q.dir, price: q.price, qty: q.qty }, toyshop: { ped: String(q.ped), rev: q.rev }, mistake: { bad: q.bad, fix: q.fix },
  cross: { words: q.words?.map(w => w.a) }
}[q.id]);

test('eight stages, each solvable, each wrong answer rejected, every tag a real knowledge component', () => {
  assert.equal(H.stations.length, 8);
  const ids = new Set();
  for (let s = 1; s <= 150; s++) for (let i = 0; i < 8; i++) {
    const q = H.q(i, LV.stationSeed(s, s % 6, i)); ids.add(q.id + (q.set ?? ''));
    assert.ok(H.check(q, solve(q)), `seed ${s} stage ${i}`);
    for (const k of q.kc) assert.ok(EBLOCKS[k], `unknown KC ${k}`);
    assert.ok(q.unit && q.hint);
    const bad = { ...solve(q) };
    if (q.id === 'ppc') bad.oc = q.oc + 1; if (q.id === 'drop') bad.sorted = bad.sorted.map(k => (k === 'land' ? 'capital' : k)); if (q.id === 'riddle') bad.words = ['X', 'Y'];
    if (q.id === 'price') bad.p = q.eq + 5; if (q.id === 'shift') bad.dir = q.dir === 'L' ? 'R' : 'L'; if (q.id === 'toyshop') bad.ped = String(-1 / q.ped);
    if (q.id === 'mistake') bad.fix = (q.fix + 1) % 3; if (q.id === 'cross') bad.words = bad.words.slice(1);
    assert.ok(!H.check(q, bad), `wrong answer accepted: seed ${s} stage ${i} ${q.id}`);
  }
  assert.ok(ids.size > 12, 'stages vary between seeds');
});

test('each game is sound economics', () => {
  for (let s = 1; s <= 300; s++) {
    const r = H.q(0, s); assert.ok(r.want >= 1 && r.want <= 3 && r.oc > 0); for (let k = 1; k < 6; k++) assert.ok(r.sleighs[k] < r.sleighs[k - 1]);
    for (let k = 2; k < 6; k++) assert.ok(r.sleighs[k - 1] - r.sleighs[k] >= r.sleighs[k - 2] - r.sleighs[k - 1], 'increasing opportunity cost: a bowed-out PPC');
    const m = H.q(3, s), e = m.prices.indexOf(m.eq);
    assert.equal(m.qd[e], m.qs[e]); m.prices.forEach((_, k) => { if (k < e) assert.ok(m.qd[k] > m.qs[k]); if (k > e) assert.ok(m.qs[k] > m.qd[k]); });
    const t = H.q(5, s), pc = (t.P1 - t.P0) / t.P0 * 100, qc = (t.Q1 - t.Q0) / t.Q0 * 100;
    assert.ok(Math.abs(qc / pc - t.ped) < 0.001, `PED ${t.ped} vs ${qc / pc}`); assert.equal(Number.isInteger(t.Q1), true);
    assert.equal(t.rev, t.P1 * t.Q1 > t.P0 * t.Q0 ? 'rise' : 'fall'); assert.equal(t.rev, (Math.abs(t.ped) < 1) === (t.P1 > t.P0) ? 'rise' : 'fall');
    const d = H.q(1, s); for (const [k] of XM.FACTORS) assert.equal(d.items.filter(x => x.k === k).length, 2);
    const c = H.q(7, s); assert.equal(c.words.length, XM.CROSS_WORDS, `crossword seed ${s}`);
    c.words.forEach(w => XM.cellsOf(w).forEach(([x, y], k) => assert.equal(c.grid[y][x], w.a[k])));
  }
});

test('letters: one per stage, scrambled, spelling the magic word; the final lock', () => {
  for (let s = 1; s <= 200; s++) {
    const L = H.code(s, s % 4), [w] = XM.magicOf(s, s % 4);
    assert.equal(L.length, 8); assert.notEqual(L.join(''), w); assert.equal([...L].sort().join(''), [...w].sort().join(''));
    assert.ok(H.finalOk(w.toLowerCase(), s, s % 4)); assert.ok(!H.finalOk(L.join(''), s, s % 4));
  }
});

test('a Christmas race: slips cost points, letters arrive in order, the sleigh starts', () => {
  const act = { hunt: 'xmas', seed: 77, teams: 2 }, team = { a: 0, b: 1 }, E = []; let id = 0;
  const ev = (u, kind, item, payload) => E.push({ id: ++id, user_id: u, kind, item: String(item), payload });
  for (let i = 0; i < 8; i++) {
    const q = H.q(i, LV.stationSeed(77, 0, i));
    if (i === 0) ev('a', 'bo-answer', i, { a: { k: 0, oc: 1 } });
    ev('a', 'bo-answer', i, { a: { ...solve(q), miss: i === 1 ? 9 : 0 } });
  }
  ev('a', 'bo-vault', 8, { code: 'WRONG' }); ev('a', 'bo-vault', 8, { code: XM.magicOf(77, 0)[0] });
  ev('b', 'bo-answer', 0, { a: solve(H.q(0, LV.stationSeed(77, 1, 0))) });
  const P = LV.foldBreakout(act, E, u => team[u]);
  assert.equal(P[0].stage, 8); assert.equal(P[0].rank, 1); assert.deepEqual(P[0].digits, H.code(77, 0));
  // 8 × 10, minus 2 for the wrong first answer, minus 3 × 2 for the capped slips, + 15 for first place, − 2 for a wrong word
  assert.equal(P[0].score, 80 - 2 - 6 + 15 - 2);
  assert.equal(P[1].stage, 1); assert.equal(P[1].digits[0], H.code(77, 1)[0]);
  assert.deepEqual(LV.actLabel({ kind: 'breakout', hunt: 'xmas' }), ['🎄', H.title]); assert.equal(LV.teamName(act, 1)[1], 'Snowmen');
  assert.equal(LV.huntOf({ kind: 'breakout' }).id, 'ped');
});
