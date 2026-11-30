// Research data (js/research.js): steps from transactions, DataShop export, opportunities, curves, item stats, BKT, AFM.
// Synthetic students as in Checkpoint Quest's tests: one skill is learned with practice, one stays flat, one is easy.
// node --test learn/tests/research.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/research.js';

function rng(seed) { let x = seed; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); }
const row = o => R.FIELDS.map(f => o[f] ?? (f === 'kc' || f === 'help' ? [] : null));

// 40 students x 12 practice sessions x 3 items: "learn" gets easier, "flat" stays near 50%, "easy" is right 97%.
function rows() {
  const r = rng(7), out = [];
  for (let s = 0; s < 40; s++) {
    const anon = 'S' + String(s).padStart(3, '0'), ab = (s - 20) / 40;
    for (let k = 0; k < 12; k++) {
      const p = { learn: Math.min(0.97, 0.3 + 0.06 * k + ab), flat: 0.5 + ab / 4, easy: 0.97 };
      ['learn', 'flat', 'easy'].forEach((kc, j) => {
        const t0 = Date.UTC(2026, 10, 1, 8) + s * 864e5 + k * 6e5 + j * 6e4, ok = r() < p[kc], base = { anon, session: `s${s}-${k}`, src: 'log', cls: 'eco9', unit: '2.6',
          activity: 'mcq', mode: 'practice', item: `q-${kc}-${k % 3}`, iv: 'v1', kc: [kc], kcv: 1, level: 0 };
        out.push(row({ ...base, time: new Date(t0).toISOString(), attempt: 1, outcome: ok ? 'correct' : 'incorrect', response: ok ? 'A' : 'B', diagnosis: ok ? null : 'trap-x', ms: 5000 }));
        if (!ok) out.push(row({ ...base, time: new Date(t0 + 4000).toISOString(), attempt: 2, outcome: 'correct', response: 'A', ms: 4000 }));
      });
    }
  }
  return out;
}

test('prepare: transactions group into steps; right first time; opportunities carry on across pages', () => {
  const all = rows(), state = { opp: {}, views: {}, lastSession: {}, open: {} };
  const cut = all.findIndex(x => x[0] === 'S020');
  const steps = [...R.prepare(all.slice(0, cut), state, { models: { coarse: () => ['unit-2.6'] } }), ...R.prepare(all.slice(cut), state, { models: { coarse: () => ['unit-2.6'] } })];
  assert.equal(steps.length, 40 * 12 * 3);
  const s0 = steps.filter(s => s.anon === 'S000' && s.kcs.Default[0] === 'learn');
  assert.deepEqual(s0.map(s => s.opp.Default[0]), [...Array(12).keys()].map(i => i + 1));
  assert.deepEqual(steps.filter(s => s.anon === 'S000').slice(0, 6).map(s => s.opp.coarse[0]), [1, 2, 3, 4, 5, 6]);
  for (const s of steps) assert.equal(s.first, s.tx[0].outcome === 'correct');
});

test('right first time needs no hint before the first try and no assisting help on it', () => {
  const b = { anon: 'S1', session: 'x', src: 'log', unit: '2.6', activity: 'ped', item: 'ped-raw', step: '3', kc: ['ped-calc'] };
  const t = s => new Date(Date.UTC(2026, 10, 1, 8, 0, s)).toISOString();
  const [hinted] = R.prepare([row({ ...b, time: t(1), outcome: 'hint', help: ['calc_hint'] }), row({ ...b, time: t(5), outcome: 'correct', help: ['calc_hint'] })]);
  assert.equal(hinted.first, false); assert.equal(hinted.hints, 1);
  const [plain] = R.prepare([row({ ...b, session: 'y', time: t(9), outcome: 'correct', help: ['plain'] })]);
  assert.equal(plain.first, true, 'plain English is how the question is shown, not help');
  const [shown] = R.prepare([row({ ...b, session: 'z', time: t(1), outcome: 'incorrect', response: '0.5' }), row({ ...b, session: 'z', time: t(3), outcome: 'incorrect' }),
    row({ ...b, session: 'z', time: t(4), outcome: 'hint', help: ['explained'] })]);
  assert.equal(shown.first, false); assert.equal(shown.firstWrong, '0.5');
  assert.equal(R.helpLevel(['explained']), 3); assert.equal(R.helpLevel(['vi', 'steps']), 2); assert.equal(R.helpLevel(['plain']), 0);
});

test('history rows of scenarios split into scenario and step', () => {
  const [s] = R.prepare([row({ anon: 'S1', session: 'a7', src: 'hist', activity: 'scen', item: 's11-lan-2', time: '2026-11-05T01:00:00Z', outcome: 'correct' })],
    undefined, { tag: id => (id === 's11-lan-2' ? ['scarcity'] : []) });
  assert.equal(s.problem, 's11-lan'); assert.equal(s.step, '2'); assert.deepEqual(s.kcs.Default, ['scarcity']);
});

test('alternative skill maps: most specific rule wins, no match keeps the Default KC', () => {
  const map = [{ activity: null, item: null, from_kc: 'ped-%', kc: ['ped-all'] }, { activity: 'ped', item: 'ped-raw', from_kc: 'ped-calc', kc: ['ped-raw-calc'] }];
  assert.deepEqual(R.remap(map, { activity: 'ped', item: 'ped-raw', kcs: ['ped-calc'] }), ['ped-raw-calc']);
  assert.deepEqual(R.remap(map, { activity: 'mcq', item: 'q26-x', kcs: ['ped-calc', 'pct-change'] }), ['ped-all', 'pct-change']);
});

test('DataShop export: one line per transaction, required columns, hints and conditions', () => {
  const steps = R.prepare(rows(), undefined, { models: { coarse: () => ['unit-2.6'] } });
  const tsv = R.toDataShop(steps, ['Default', 'coarse'], k => (k === 'unit-2.6' ? '2.6' : 'x')), lines = tsv.replace(/\n$/, '').split('\n'), head = lines[0].split('\t');
  ['Anon Student Id', 'Session Id', 'Time', 'Problem Name', 'Step Name', 'Attempt At Step', 'Outcome', 'Input', 'Help Level', 'KC (Default)', 'KC (coarse)', 'Opportunity (Default)', 'Condition Name']
    .forEach(h => assert.ok(head.includes(h), h));
  assert.equal(lines.length - 1, steps.reduce((n, s) => n + s.tx.length, 0));
  for (const l of lines.slice(1)) assert.equal(l.split('\t').length, head.length);
  assert.ok(!tsv.includes('undefined') && !tsv.includes('null'));
  const b = { anon: 'S1', session: 'p', src: 'log', unit: '2.6', activity: 'ped', item: 'ped-raw', step: '3', kc: ['ped-calc'], condition: 'fade:B', iv: 'g2' };
  const t = s => new Date(Date.UTC(2026, 10, 1, 8, 0, s)).toISOString();
  const st = R.prepare([row({ ...b, time: t(4), outcome: 'incorrect', response: '0.67', diagnosis: 'inverted', ms: 4000 }), row({ ...b, time: t(6), outcome: 'hint', help: ['calc_hint'], ms: 2000 }),
    row({ ...b, time: t(9), outcome: 'correct', response: '-1.5', ms: 3000, confidence: 2 })]);
  const L = R.toDataShop(st).replace(/\n$/, '').split('\n'), H = L[0].split('\t'), col = (i, h) => L[i].split('\t')[H.indexOf(h)];
  assert.deepEqual([1, 2, 3].map(i => col(i, 'Outcome')), ['INCORRECT', 'HINT', 'CORRECT']);
  assert.deepEqual([1, 2, 3].map(i => col(i, 'Student Response Type')), ['ATTEMPT', 'HINT_REQUEST', 'ATTEMPT']);
  assert.deepEqual([1, 2, 3].map(i => col(i, 'Attempt At Step')), ['1', '2', '2']);
  assert.deepEqual([1, 2, 3].map(i => col(i, 'Help Level')), ['', '1', '']);
  assert.equal(col(1, 'Feedback Classification'), 'inverted'); assert.equal(col(1, 'Input'), '0.67');
  assert.equal(col(1, 'Condition Name'), 'fade'); assert.equal(col(1, 'Condition Type'), 'B');
  assert.equal(col(1, 'Time'), '2026-11-01 08:00:04'); assert.equal(col(1, 'Duration (sec)'), '4.0');
});

test('learning curves: the learned KC falls, the flat one does not, the easy one is low and flat', () => {
  const steps = R.prepare(rows()), c = Object.fromEntries(R.curves(steps).map(x => [x.kc, x]));
  assert.ok(c.learn.curve[0].err > c.learn.curve[c.learn.curve.length - 1].err + 0.2);
  assert.equal(c.learn.category, 'good');
  assert.equal(c.flat.category, 'no learning');
  assert.equal(c.easy.category, 'low and flat');
});

test('item stats, BKT and AFM give the expected shapes', () => {
  const steps = R.prepare(rows());
  const items = R.itemStats(steps);
  assert.ok(items.every(i => i.n === 40));
  assert.ok(items.filter(i => i.problem.startsWith('q-easy')).every(i => i.facility > 0.85 && i.facility > items.find(j => j.problem.startsWith('q-flat')).facility));
  assert.ok(items.some(i => i.flag === 'too easy'));
  assert.equal(items[0].topWrong ? items[0].topWrong.input : 'B', 'B');
  const b = Object.fromEntries(R.bkt(steps).map(x => [x.kc, x]));
  assert.ok(b.learn.params.T >= b.flat.params.T, 'the learned KC has the higher learning rate');
  const f = R.afm(steps), g = Object.fromEntries(f.kc.map(x => [x.kc, x]));
  assert.ok(g.learn.gamma > g.flat.gamma, 'AFM learning rate higher for the learned KC');
  assert.ok(g.easy.beta > g.flat.beta, 'AFM easiness higher for the easy KC');
  assert.ok(Number.isFinite(f.bic) && f.rmse > 0 && f.rmse < 0.5);
});
