import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import * as snarkjs from 'snarkjs';

import { COUNTRIES } from '../lib/countries.js';
import { lookThrough } from '../lib/model.js';
import { newSalt, problem, prove, witness } from '../lib/prove.js';

const wasm = 'keys/lookthrough.wasm';
const zkey = 'keys/lookthrough.zkey';
const key = JSON.parse(readFileSync('keys/verification_key.json'));
after(() => globalThis.curve_bn128?.terminate());

const X = 777;
const base = () => ({
  1: [{ company: 2, stake: 3000 }, { company: 3, stake: 2000 }, { person: 13, stake: 2400 }, { person: 14, stake: 2400 }, { person: 15, stake: 200 }],
  2: [{ person: X, stake: 6000 }, { person: 11, stake: 4000 }],
  3: [{ person: X, stake: 4500 }, { person: 12, stake: 5500 }],
});
const wrap = (regs) => Object.fromEntries(Object.entries(regs).map(([k, lines]) => [k, { lines, salt: newSalt() }]));
const Q = { limitBps: 2500, rule: 0, inclusive: true };
// Building the witness runs every constraint, so a lie fails here before any proof exists.
const accepts = async (input) => {
  try {
    await snarkjs.wtns.calculate(input, wasm, { type: 'mem' });
    return true;
  } catch (e) {
    if (!/Assert Failed/.test(String(e))) throw e;
    return false;
  }
};
const make = (regs, slots, q, cleared) => witness({ slots, registers: wrap(regs), ...q, cleared });
/** The circuit must accept the true answer and refuse the false one. */
const agrees = async (regs, slots, q) => {
  const { cleared } = lookThrough({ registers: regs, target: slots[0], ...q });
  assert.equal(await accepts(await make(regs, slots, q, cleared)), true, 'true answer refused ' + JSON.stringify({ regs, q, cleared }));
  assert.equal(await accepts(await make(regs, slots, q, !cleared)), false, 'false answer accepted ' + JSON.stringify({ regs, q, cleared }));
  return cleared;
};

test('a real proof checks out, and a changed answer or register does not', async () => {
  const { proof, publicSignals } = await prove(await make(base(), [1, 2, 3], Q, false), wasm, zkey);
  assert.equal(await snarkjs.groth16.verify(key, publicSignals, proof), true);
  for (const i of publicSignals.keys()) {
    const changed = [...publicSignals];
    changed[i] = String(BigInt(changed[i]) + 1n);
    assert.equal(await snarkjs.groth16.verify(key, changed, proof), false, 'signal ' + i);
  }
});

test('finds the hidden 27% owner', async () => assert.equal(await agrees(base(), [1, 2, 3], Q), false));

test('each country gets its own answer', async () => {
  const regs = base();
  regs[3][0].person = 16; // Mr X is behind Alder only
  const got = {};
  for (const [k, c] of Object.entries(COUNTRIES)) got[k] = await agrees(regs, [1, 2, 3], c);
  assert.deepEqual(got, { NG: false, IN: false, TR: true, BR: true });
});

test('exactly the limit', async () => {
  const regs = { 1: [2500, 2499, 2499, 2499, 3].map((stake, i) => ({ person: i + 1, stake })) };
  assert.equal(await agrees(regs, [1], Q), false);
  assert.equal(await agrees(regs, [1], { ...Q, inclusive: false }), true);
});

test("India's rule: over half at every level, direct shares alone are not reported", async () => {
  const q = { limitBps: 1000, rule: 1, inclusive: true };
  const top = [{ company: 2, stake: 1500 }, { person: 1, stake: 4000 }, { person: 2, stake: 4500 }];
  const run = (two, three) => agrees({ 1: top, 2: two, ...(three && { 3: three }) }, three ? [1, 2, 3] : [1, 2], q);
  assert.equal(await run([{ person: X, stake: 5000 }, { person: 9, stake: 5000 }]), true);
  assert.equal(await run([{ person: X, stake: 5001 }, { person: 9, stake: 4999 }]), false);
  assert.equal(await run([{ company: 3, stake: 7000 }, { person: 9, stake: 3000 }], [{ person: X, stake: 10000 }]), false);
});

test('a bad register can never be proved, whatever answer is claimed', async () => {
  const bad = [
    [{ person: 1, stake: 2000 }, { person: 2, stake: 2000 }],
    [{ person: 1, stake: 9000 }, { person: 2, stake: 2000 }],
    [{ person: 0, stake: 8000 }, { person: 2, stake: 2000 }],
    [{ person: 1, stake: 3000 }, { person: 1, stake: 3000 }, { person: 2, stake: 4000 }],
  ];
  for (const lines of bad) {
    assert.notEqual(problem(lines), '');
    for (const cleared of [true, false]) assert.equal(await accepts(await make({ 1: lines }, [1], Q, cleared)), false);
  }
});

test('nothing can be hidden by leaving a company out or bending the inputs', async () => {
  const good = await make(base(), [1, 2, 3], Q, false);
  assert.equal(await accepts(good), true);
  const p = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
  const twist = async (change) => {
    const w = structuredClone(good);
    change(w);
    for (const cleared of [0n, 1n]) assert.equal(await accepts({ ...w, cleared }), false, change.toString());
  };
  await twist((w) => (w.active = 2n)); // drop Birch
  await twist((w) => (w.active = 4n));
  await twist((w) => (w.active = 0n));
  await twist((w) => (w.shape = 0n)); // call the companies people
  await twist((w) => (w.shape |= 3n << 4n)); // link to an unused slot
  await twist((w) => (w.shape |= 1n << 12n)); // Alder owns itself
  await twist((w) => (w.rule = 3n));
  await twist((w) => (w.inclusive = 2n));
  await twist((w) => (w.salt[1] += 1n));
  await twist((w) => (w.stake[6] = 5999n));
  await twist((w) => { w.stake[6] = p - 1n; w.stake[7] = 10001n; });
  await twist((w) => (w.person[6] = 778n));
  await twist((w) => (w.commitment[3] = 5n));
});

test('matches the plain calculator on 120 random structures', async () => {
  let seed = 7;
  const rnd = (n) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff), (seed >> 8) % n);
  const split = (n) => {
    const cuts = Array.from({ length: n - 1 }, () => rnd(10001)).sort((a, b) => a - b);
    return [...cuts, 10000].map((c, i) => c - (i ? cuts[i - 1] : 0));
  };
  const seen = { pass: 0, fail: 0 };
  for (let round = 0; round < 120; round++) {
    const regs = {};
    for (let c = 1; c <= 4; c++) {
      const later = [2, 3, 4].filter((d) => d > c && (d === c + 1 || rnd(2)));
      const ids = [1, 2, 3, 4, 5, 6, 7].sort(() => rnd(3) - 1).slice(0, 1 + rnd(6 - later.length));
      const holders = [...later.map((company) => ({ company })), ...ids.map((person) => ({ person }))];
      regs[c] = split(holders.length).map((stake, i) => ({ ...holders[i], stake }));
    }
    const country = Object.values(COUNTRIES)[rnd(4)];
    const q = rnd(2) ? country : { limitBps: [500, 2500, 4000, 6000, 9000][rnd(5)], rule: rnd(3), inclusive: rnd(2) === 1 };
    seen[(await agrees(regs, [1, 2, 3, 4], q)) ? 'pass' : 'fail']++;
  }
  console.log('random structures', seen);
  assert.ok(seen.pass > 10 && seen.fail > 10);
});
