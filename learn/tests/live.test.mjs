// The live-session engine's pure core (js/live.js). node --test learn/tests/live.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as LV from '../js/live.js';

const ev = (id, user_id, kind, item, payload = {}) => ({ id, user_id, kind, item: String(item), payload, at: `2026-12-07T01:00:${String(id % 60).padStart(2, '0')}Z` });
// The right answer to a breakout question, worked out the way a student would
const solve = q => q.id === 'words' ? q.key : q.id === 'calc' ? String(q.answer) : q.id === 'order' ? q.items.map((_, k) => k) : q.answer;

test('seeds: the same seed gives the same questions and order on every device', () => {
  assert.deepEqual(LV.stationQ(1, 42), LV.stationQ(1, 42));
  assert.deepEqual(LV.quizOrder('q26-calc', 's1'), LV.quizOrder('q26-calc', 's1'));
  assert.equal(LV.vaultCode(7, 0), LV.vaultCode(7, 0));
  assert.match(LV.vaultCode(7, 3), /^\d{5}$/);
});

test('breakout: every stall question has one right answer, across 400 seeds', () => {
  for (let s = 1; s <= 400; s++) for (let i = 0; i < LV.STATIONS.length; i++) {
    const q = LV.stationQ(i, LV.stationSeed(s, s % 6, i));
    assert.ok(LV.checkStation(q, solve(q)), `seed ${s} stall ${i}`);
    assert.ok(q.kc && q.kc.length, 'tagged with a KC');
    if (q.id === 'calc') { assert.ok(!LV.checkStation(q, String(1 / q.answer)) || Math.abs(q.answer) === 1, 'inverted formula is wrong'); assert.ok(Math.abs(q.answer) > 0 && Math.abs(q.answer) < 6); }
    if (q.id === 'curve') assert.ok(!LV.checkStation(q, q.answer === 'el' ? 'in' : 'el'));
    if (q.id === 'revenue') {
      const exp = q.ped === -1 ? 'same' : (Math.abs(q.ped) < 1) === q.up ? 'rise' : 'fall';
      assert.equal(q.answer, exp, `${q.good} ${q.ped} ${q.up}`);
    }
    if (q.id === 'order') assert.ok(!q.start.every((v, k) => v === k), 'never starts already in order');
    if (q.id === 'words') assert.equal(new Set(q.defs).size, 4);
  }
});

test('breakout: progress, penalties, hints, the cash box and finishing places', () => {
  const act = { seed: 99, teams: 2 }, teamOf = u => ({ a: 0, b: 0, c: 1 })[u];
  const q = (t, i) => LV.stationQ(i, LV.stationSeed(99, t, i));
  const E = [];
  let id = 0;
  E.push(ev(++id, 'a', 'bo-answer', 0, { a: { wrong: 'x' } }));           // team 0 wrong at stall 0
  E.push(ev(++id, 'b', 'bo-hint', 0));                                    // a hint
  E.push(ev(++id, 'b', 'bo-answer', 0, { a: solve(q(0, 0)) }));           // right: 10 - 2 - 3 = 5
  E.push(ev(++id, 'a', 'bo-answer', 0, { a: solve(q(0, 0)) }));           // late answer to a solved stall: ignored
  E.push(ev(++id, 'a', 'bo-answer', 3, { a: solve(q(0, 3)) }));           // skipping ahead: ignored
  for (let i = 1; i < 5; i++) E.push(ev(++id, i % 2 ? 'a' : 'b', 'bo-answer', i, { a: solve(q(0, i)) }));
  E.push(ev(++id, 'a', 'bo-vault', 5, { code: '00000' }));                // wrong code
  E.push(ev(++id, 'a', 'bo-vault', 5, { code: LV.vaultCode(99, 0) }));
  for (let i = 0; i < 5; i++) E.push(ev(++id, 'c', 'bo-answer', i, { a: solve(q(1, i)) }));
  E.push(ev(++id, 'c', 'bo-vault', 5, { code: LV.vaultCode(99, 1) }));
  E.push(ev(++id, 'z', 'bo-answer', 0, { a: 'x' }));                      // not in a team: ignored
  const P = LV.foldBreakout(act, E, teamOf);
  assert.equal(P[0].stage, 5); assert.ok(P[0].done); assert.equal(P[0].rank, 1);
  assert.equal(P[0].digits.join(''), LV.vaultCode(99, 0));
  assert.equal(P[0].score, 5 + 40 + 15 - 2);
  assert.equal(P[1].rank, 2); assert.equal(P[1].score, 50 + 10);
  assert.deepEqual(P[0].hints, [0]);
});

test('live quiz: first answer counts, speed points, the most chosen wrong answer', () => {
  const it = LV.quizItem('q26-calc'), wrongK = it.options.findIndex(o => !o.right);
  const r = LV.foldQuiz('q26-calc', 20, [ev(1, 'a', 'answer', 'q26-calc', { k: 0, ms: 2000 }), ev(2, 'a', 'answer', 'q26-calc', { k: wrongK, ms: 3000 }),
    ev(3, 'b', 'answer', 'q26-calc', { k: wrongK, ms: 5000 }), ev(4, 'c', 'answer', 'q26-calc', { k: 0, ms: 19000 }), ev(5, 'd', 'answer', 'other', { k: 0 })]);
  assert.equal(r.n, 3); assert.equal(r.right, 2); assert.equal(r.counts[0], 2); assert.equal(r.counts[wrongK], 1);
  assert.ok(r.by.a.pts > r.by.c.pts && r.by.c.pts >= 500); assert.equal(r.by.b.pts, 0);
  assert.equal(r.trap, it.options[wrongK].trap);
  if (r.trap) assert.ok(typeof r.trapText === 'string' && !r.trapText.includes('[object'), 'the trap is explained in words');
  const tot = LV.quizTotals([r, r]); assert.equal(tot[0].uid, 'a'); assert.equal(tot[0].right, 2);
  assert.equal(LV.quizPick('2.6', 5, 'x').length, 5);
  for (const id of LV.quizPick('2.6', 12, 'y')) assert.equal(LV.quizItem(id).options.filter(o => o.right).length, 1);
});

test('poll and everyone-writes: the last vote or answer counts', () => {
  const p = LV.foldPoll('p1', 3, [ev(1, 'a', 'vote', 'p1', { k: 0 }), ev(2, 'a', 'vote', 'p1', { k: 2 }), ev(3, 'b', 'vote', 'p1', { k: 2 }), ev(4, 'c', 'vote', 'p1', { k: 9 })]);
  assert.deepEqual(p.counts, [0, 0, 2]); assert.equal(p.n, 2);
  const w = LV.foldWrite('w1', [ev(1, 'a', 'write', 'w1', { text: 'first' }), ev(2, 'a', 'write', 'w1', { text: 'second' })]);
  assert.equal(w.by.a.text, 'second'); assert.equal(w.n, 1);
});

test('cold call: everyone once before anyone twice; "come back to" after the next student', () => {
  const here = ['a', 'b', 'c', 'd', 'e'];
  for (let s = 0; s < 50; s++) {
    const r = LV.rngOf(s + 1), hist = [];
    for (let k = 0; k < here.length; k++) hist.push(LV.nextPick(here, hist, [], r));
    assert.deepEqual(hist.slice().sort(), here, 'a full round picks each student once');
  }
  const h = ['a'], back = ['a'];
  const next = LV.nextPick(here, h, back);
  assert.notEqual(next, 'a', 'not straight away');
  assert.equal(LV.nextPick(here, [...h, next], back), 'a', 'but right after the next student');
  assert.equal(LV.nextPick([], [], []), null);
});

test('peer marking: nobody marks their own answer; marks fold with the keyword check', () => {
  for (let n = 2; n <= 30; n++) {
    const us = Array.from({ length: n }, (_, i) => 'u' + i), m = LV.assignPeers(us, n * 7);
    assert.equal(Object.keys(m).length, n);
    assert.deepEqual(Object.values(m).sort(), us.slice().sort(), 'every answer is marked once');
    for (const [mk, au] of Object.entries(m)) assert.notEqual(mk, au);
  }
  assert.deepEqual(LV.assignPeers(['solo'], 1), {});
  const q = LV.peerQuestion('p26-calc');
  const r = LV.foldPeer(q, [ev(1, 'a', 'peer-answer', q.id, { text: 'The % change in price is 25% and quantity falls 12.5% so PED = -0.5 which is inelastic' }),
    ev(2, 'b', 'peer-mark', q.id, { author: 'a', ticks: [0, 1, 99], comment: 'good' })]);
  assert.ok(r.ans.a.auto >= 2); assert.deepEqual(r.marks.a.ticks, [0, 1]); assert.equal(r.marks.a.marks, 2);
});

test('chains: built from the content, start scrambled, scored by position', () => {
  assert.ok(LV.CHAINS.length >= 20);
  for (const c of LV.CHAINS) {
    assert.ok(c.lines.length >= 3 && c.lines.every(l => l && !/[{}]/.test(l)), c.id);
    const s = LV.chainStart(c, 'x'); assert.ok(!s.every((v, i) => v === i), c.id);
  }
  const c = LV.CHAINS[0], n = c.lines.length, right = c.lines.map((_, i) => i);
  const r = LV.foldChain(c, [ev(1, 'a', 'order', c.id, { ord: right }), ev(2, 'b', 'order', c.id, { ord: right.slice().reverse() })]);
  assert.equal(r.n, 2); assert.equal(r.full, 1);
  const rev = right.slice().reverse().filter((v, i) => v === i).length / n; assert.equal(r.avg, (1 + rev) / 2); assert.ok(r.hardest);
});

test('teams: similar sizes, English levels spread', () => {
  const m = Array.from({ length: 23 }, (_, i) => ({ user_id: 'u' + i, band: i % 4 }));
  const t = LV.makeTeams(m, 5, 3), size = [0, 0, 0, 0, 0], b3 = [0, 0, 0, 0, 0];
  m.forEach(x => { size[t[x.user_id]]++; if (x.band === 3) b3[t[x.user_id]]++; });
  assert.ok(Math.max(...size) - Math.min(...size) <= 1, String(size));
  assert.ok(Math.max(...b3) - Math.min(...b3) <= 1, 'strongest English speakers spread out');
});

test('solo breakout: one lane per student, late arrivals get a lane or join the smallest team, race order', () => {
  const m = ['c', 'a', 'b', 'd'].map(u => ({ user_id: u }));
  const t = LV.soloTeams(m, 5);
  assert.deepEqual(Object.values(t).sort(), [0, 1, 2, 3]); assert.deepEqual(LV.soloTeams(m, 5), t);
  const solo = LV.addArrivals(t, 4, ['a', 'e', 'f'], true);
  assert.equal(solo.n, 6); assert.equal(solo.teams.e, 4); assert.equal(solo.teams.f, 5); assert.equal(solo.teams.a, t.a);
  const tm = LV.addArrivals({ a: 0, b: 0, c: 1 }, 2, ['d', 'e'], false);
  assert.equal(tm.n, 2); assert.equal(tm.teams.d, 1); assert.ok([0, 1].includes(tm.teams.e));
  // own numbers and own code for each student, scored like a team of one
  const act = { seed: 11, teams: 4, solo: true, who: { 0: ['Ann'], 1: ['Bo'], 2: ['Cy'], 3: ['Di'] } };
  assert.notEqual(LV.vaultCode(11, 0), LV.vaultCode(11, 1));
  const solveQ = (lane, i) => { const q = LV.stationQ(i, LV.stationSeed(11, lane, i)); return q.id === 'words' ? q.key : q.id === 'calc' ? String(q.answer) : q.id === 'order' ? q.items.map((_, k) => k) : q.answer; };
  const E = [{ id: 1, user_id: 'b', kind: 'bo-answer', item: '0', payload: { a: solveQ(t.b, 0) } }];
  const P = LV.foldBreakout(act, E, u => t[u]);
  assert.equal(P[t.b].stage, 1); assert.equal(P[t.a].stage, 0);
  act.prog = P; assert.equal(LV.raceOrder(act)[0], t.b, 'furthest first');
  assert.deepEqual(LV.laneLabel(act, 1), [LV.AVATARS[1], 'Bo']); assert.deepEqual(LV.laneLabel({ solo: false }, 1), LV.TEAM_NAMES[1]);
});

test('students choose teams; the teacher moves win; moves mid-race keep earlier answers with the old team', () => {
  const ev = [{ kind: 'bo-team', user_id: 'a', payload: { t: 1 } }, { kind: 'bo-team', user_id: 'b', payload: { t: 0 } }, { kind: 'bo-team', user_id: 'a', payload: { t: 0 } },
    { kind: 'bo-team', user_id: 'c', payload: { t: 7 } }, { kind: 'bo-answer', user_id: 'b', payload: { t: 1 } }];
  assert.deepEqual(LV.chosenTeams(ev, 2), { a: 0, b: 0 });
  assert.deepEqual(LV.chosenTeams(ev, 2, { b: 1, a: -1, d: 0 }), { b: 1, d: 0 });
  const act = { seed: 5, teams: 2, base: { a: 0, b: 1 }, moves: [{ u: 'a', t: 1, at: 10 }] }, now = { a: 1, b: 1 };
  assert.equal(LV.teamAt(act, now, 'a', 9), 0); assert.equal(LV.teamAt(act, now, 'a', 11), 1); assert.equal(LV.teamAt(act, now, 'c', 3), undefined);
  // a's right answer at id 5 opens team 0's first stall; after the move a answers for team 1
  const q0 = LV.stationQ(0, LV.stationSeed(5, 0, 0)), q1 = LV.stationQ(0, LV.stationSeed(5, 1, 0));
  const ans = q => q.id === 'words' ? q.key : q.id === 'calc' ? String(q.answer) : q.id === 'order' ? q.items.map((_, k) => k) : q.answer;
  const P = LV.foldBreakout(act, [{ id: 5, kind: 'bo-answer', user_id: 'a', item: '0', payload: { a: ans(q0) } }, { id: 12, kind: 'bo-answer', user_id: 'a', item: '0', payload: { a: ans(q1) } }], (u, id) => LV.teamAt(act, now, u, id));
  assert.equal(P[0].stage, 1); assert.equal(P[1].stage, 1);
});
