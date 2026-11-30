// The skill map for research (js/kcmap.js): every item is tagged, scenario step names are stable and unique.
// node --test learn/tests/kcmap.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../js/kcmap.js';
import { ITEMS } from '../js/content.js';
import { EBLOCKS, KC_VERSION } from '../js/eengine.js';
import { SCENARIOS } from '../js/u1s.js';
import { SCENARIOS2 } from '../js/u2s.js';

test('every item in the app has at least one known knowledge component', () => {
  const ids = Object.keys(ITEMS);
  assert.ok(ids.length > 400);
  for (const id of ids) {
    const kc = K.kcFor(id);
    assert.ok(kc.length, `${id} has no KC`);
    for (const k of kc) assert.ok(EBLOCKS[k] || k === K.ENGLISH_KC, `${id}: unknown KC ${k}`);
  }
});

test('earlier answers tag like new ones: Build it up, baseline, scenario written steps, traps', () => {
  assert.deepEqual(K.kcFor('b:opp-cost:2'), ['opp-cost']);
  assert.deepEqual(K.kcFor('b2-3'), [K.ENGLISH_KC]);
  assert.ok(K.kcFor('s11-lan-x').length > 0);
  assert.deepEqual(K.kcFor('ped-raw'), ['pct-change']);
  assert.deepEqual(K.kcFor('no-such-item'), []);
});

test('coarse map: one KC per syllabus unit', () => {
  assert.deepEqual(K.coarse(['ped-calc', 'pct-change']), ['unit-2.6']);
  assert.deepEqual(K.coarse(['scarcity', 'factors']), ['unit-1.1', 'unit-1.2']);
  assert.equal(K.unitOfKc(K.ENGLISH_KC), 'english');
  assert.equal(K.KC_VERSION, KC_VERSION);
});

test('scenario step names: unique within each scenario, short enough for the log, unchanged by reordering', () => {
  for (const s of [...SCENARIOS, ...SCENARIOS2]) {
    const names = s.steps.map(K.stepName);
    assert.equal(new Set(names).size, names.length, s.id);
    for (const n of names) assert.ok(n.length <= 20 && /^[a-z0-9-]+$/.test(n), `${s.id}: ${n}`);
    assert.deepEqual([...s.steps].reverse().map(K.stepName), [...names].reverse());
  }
  assert.equal(K.stepName({ type: 'explain', q: 'Explain…' }), 'x');
});
