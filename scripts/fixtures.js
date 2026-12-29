// Writes the checking key into the contract, and real proofs for the contract's tests.
import { readFileSync, writeFileSync } from 'node:fs';
import { COUNTRIES } from '../lib/countries.js';
import { lookThrough } from '../lib/model.js';
import { encodeKey, encodeProof, prove, witness } from '../lib/prove.js';
import { EXAMPLES } from '../lib/examples.js';

const key = encodeKey(JSON.parse(readFileSync('keys/verification_key.json')));
const lit = (hex) => `hex(b"${hex}")`;
const src = `// Made by scripts/fixtures.js from keys/verification_key.json. Do not edit.
const fn digit(c: u8) -> u8 {
    if c <= b'9' {
        c - b'0'
    } else {
        c - b'a' + 10
    }
}

const fn hex<const N: usize, const M: usize>(s: &[u8; M]) -> [u8; N] {
    let mut out = [0u8; N];
    let mut i = 0;
    while i < N {
        out[i] = digit(s[2 * i]) * 16 + digit(s[2 * i + 1]);
        i += 1;
    }
    out
}

pub const ALPHA: [u8; 64] = ${lit(key.alpha)};
pub const BETA: [u8; 128] = ${lit(key.beta)};
pub const GAMMA: [u8; 128] = ${lit(key.gamma)};
pub const DELTA: [u8; 128] = ${lit(key.delta)};
pub const IC: [[u8; 64]; ${key.ic.length}] = [
${key.ic.map((p) => `    ${lit(p)},`).join('\n')}
];
`;
writeFileSync('contract/src/key.rs', src);

const out = {};
for (const [name, registers] of Object.entries(EXAMPLES)) {
  for (const [code, country] of Object.entries(COUNTRIES)) {
    const plain = Object.fromEntries(Object.entries(registers).map(([k, v]) => [k, v.lines]));
    const { cleared } = lookThrough({ registers: plain, target: 1, ...country });
    const input = await witness({ slots: [1, 2, 3], registers, ...country, cleared });
    const { proof } = await prove(input, 'keys/lookthrough.wasm', 'keys/lookthrough.zkey');
    out[`${name}_${code}`] = {
      cleared, proof: encodeProof(proof),
      commitments: input.commitment.slice(0, 3).map((c) => c.toString(16).padStart(64, '0')),
    };
  }
}
writeFileSync('contract/fixtures/proofs.json', JSON.stringify(out, null, 1) + '\n');
console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.cleared ? 'pass' : 'stop'}`).join('\n'));
await globalThis.curve_bn128?.terminate();

const { list, proofArg, word } = await import('../lib/chain.js');
const p = out.open_TR;
writeFileSync('contract/fixtures/args.json', JSON.stringify({
  proof: proofArg(p.proof).toXDR('hex'), list: list([1, 2, 3]).toXDR('hex'), word: word('0x' + p.commitments[0]).toXDR('hex'),
}, null, 1) + '\n');
