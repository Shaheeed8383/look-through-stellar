import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as snarkjs from 'snarkjs';

import { COUNTRIES } from '../lib/countries.js';
import { lookThrough } from '../lib/model.js';
import { newSalt, witness } from '../lib/prove.js';
import { read } from '../lib/structure.js';

after(() => globalThis.curve_bn128?.terminate());
const co = (name, ...lines) => ({ name, lines: lines.map(([holder, pct]) => ({ holder, stake: pct * 100 })) });

test('typed companies become a structure the proof accepts, in any order', async () => {
  // Gamma holds Beta and Alpha, and is typed before them.
  const s = read([co('Target', ['beta ', 40], ['Alpha', 30], ['Z', 30]), co('Gamma', ['Ms  Y', 100]), co('Alpha', ['Gamma', 50], ['Q', 50]), co('Beta', ['GAMMA', 50], ['ms y', 50])]);
  assert.equal(s.problem, undefined);
  assert.equal(s.slots[0], 1);
  assert.equal(s.slots[3], 2);
  const q = { target: 1, ...COUNTRIES.BR };
  const r = lookThrough({ registers: s.registers, ...q });
  assert.deepEqual(r.over.map(([id, t]) => [s.people[id], Number(t) / 1e14]), [['Ms Y', 55], ['Z', 30]]);
  const registers = Object.fromEntries(Object.entries(s.registers).map(([k, lines]) => [k, { lines, salt: newSalt() }]));
  await snarkjs.wtns.calculate(await witness({ slots: s.slots, registers, ...q, cleared: false }), 'keys/lookthrough.wasm', { type: 'mem' });
});

test('says what is wrong, and where', () => {
  const cases = [
    [[co('A', ['B', 100]), co('B', ['A', 100])], /owning itself/, 0],
    [[co('A', ['A', 100])], /owning itself/, 0],
    [[co('A', ['X', 100]), co('B', ['Y', 100])], /Nobody lists/, 1],
    [[co('A', ['X', 90])], /add up/, 0],
    [[co('A', ['X', 50], ['x', 50])], /twice/, 0],
    [[co('A', ['B', 50], ['b', 50]), co('B', ['X', 100])], /twice/, 0],
    [[co('A', ['', 100])], /needs/, 0],
    [[co('', ['X', 100])], /name/, 0],
    [[co('A', ['X', 100]), co(' a', ['X', 100])], /same name/, 1],
  ];
  for (const [input, text, at] of cases) {
    const got = read(input);
    assert.match(got.problem ?? '', text);
    assert.equal(got.at, at);
  }
});
