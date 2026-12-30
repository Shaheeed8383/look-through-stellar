// Turns registers into a private proof. Runs in Node and in the browser; nothing here talks to a network.
import { buildPoseidon } from 'circomlibjs';
import * as snarkjs from 'snarkjs';

export const N = 4; // companies in one case, target included
export const L = 6; // lines in one register

// BN254 (here called bn128) is the curve Stellar and circom share. It gives about 100 bits of security, not 128.
let hasher;
const poseidon = async (inputs) => {
  hasher ??= await buildPoseidon('bn128');
  return hasher.F.toObject(hasher(inputs));
};

/** A random number that stops anyone guessing a register from its public fingerprint. */
export function newSalt() {
  const b = crypto.getRandomValues(new Uint8Array(31));
  return b.reduce((n, x) => (n << 8n) | BigInt(x), 0n);
}

/** Six lines, padded with blanks. Each line is { person, stake } or { company, stake }. */
export function pad(lines) {
  if (lines.length > L) throw new Error(`A register holds at most ${L} lines.`);
  return [...lines, ...Array(L - lines.length).fill({ person: 0, stake: 0 })];
}

/** Explains what is wrong with a register, or returns ''. The proof enforces the same rules. */
export function problem(lines) {
  const people = lines.filter((l) => !l.company).map((l) => l.person ?? 0);
  const named = people.filter(Boolean);
  if (lines.length > L) return `A register holds at most ${L} lines.`;
  if (lines.some((l) => !Number.isInteger(l.stake) || l.stake < 0 || l.stake > 10000)) return 'Each share must be from 0% to 100%.';
  if (lines.some((l) => !l.company && !l.person && l.stake)) return 'A person with shares needs a name or ID.';
  if (new Set(named).size !== named.length) return 'The same person appears twice. Combine the lines.';
  if (lines.reduce((s, l) => s + l.stake, 0) !== 10000) return 'The shares must add up to 100%.';
  return '';
}

/** The public fingerprint of a register. */
export async function fingerprint(lines, salt) {
  const six = pad(lines);
  const packed = six.reduce((n, l, k) => n + (BigInt(l.stake) << BigInt(14 * k)), 0n);
  return poseidon([...six.map((l) => BigInt(l.company ? 0 : l.person)), packed, salt]);
}

/**
 * slots: company ids, target first, each one after every company it is held through.
 * registers: { [id]: { lines, salt } }
 */
export async function witness({ slots, registers, limitBps, rule, inclusive, cleared }) {
  const at = (id) => {
    const i = slots.indexOf(id);
    if (i < 1) throw new Error('Missing register for company ' + id);
    return i;
  };
  let shape = 0n;
  const person = [], stake = [], salt = [], commitment = [];
  for (let c = 0; c < N; c++) {
    const r = c < slots.length ? registers[slots[c]] : null;
    const lines = pad(r ? r.lines : []);
    for (const l of lines) {
      if (l.company) shape |= BigInt(at(l.company)) << BigInt(2 * person.length);
      person.push(BigInt(l.company ? 0 : l.person));
      stake.push(BigInt(l.stake));
    }
    salt.push(r ? r.salt : 0n);
    commitment.push(r ? await fingerprint(r.lines, r.salt) : 0n);
  }
  return {
    commitment, shape, active: BigInt(slots.length), limitBps: BigInt(limitBps), rule: BigInt(rule),
    inclusive: inclusive ? 1n : 0n, cleared: cleared ? 1n : 0n, person, stake, salt,
  };
}

export const prove = (input, wasm, zkey) => snarkjs.groth16.fullProve(input, wasm, zkey, undefined, undefined, { singleThread: true });

const hex = (n) => BigInt(n).toString(16).padStart(64, '0');
/** Byte order used by Stellar: big-endian, and the imaginary half of each G2 number first. */
export const encodeG1 = (p) => hex(p[0]) + hex(p[1]);
export const encodeG2 = (p) => hex(p[0][1]) + hex(p[0][0]) + hex(p[1][1]) + hex(p[1][0]);
export const encodeProof = (p) => ({ a: encodeG1(p.pi_a), b: encodeG2(p.pi_b), c: encodeG1(p.pi_c) });
export const encodeKey = (k) => ({
  alpha: encodeG1(k.vk_alpha_1), beta: encodeG2(k.vk_beta_2), gamma: encodeG2(k.vk_gamma_2), delta: encodeG2(k.vk_delta_2),
  ic: k.IC.map(encodeG1),
});
