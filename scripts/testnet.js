// Puts Look-Through on Stellar TESTNET and runs two cases from start to finish.
// It makes its own throwaway accounts, funded with free test money. No wallet and no secret key of yours is involved.
// Usage: node scripts/testnet.js path/to/look_through.wasm
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Address, Asset, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative } from '@stellar/stellar-sdk';
import { list, proofArg, u32, word } from '../lib/chain.js';
import { COUNTRIES } from '../lib/countries.js';
import { EXAMPLES } from '../lib/examples.js';
import { lookThrough } from '../lib/model.js';
import { encodeProof, pad, prove, witness } from '../lib/prove.js';

const server = new rpc.Server('https://soroban-testnet.stellar.org');
const wasm = readFileSync(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];

async function send(who, what, ...operations) {
  const account = await server.getAccount(who.publicKey());
  const builder = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: Networks.TESTNET }).setTimeout(120);
  operations.forEach((o) => builder.addOperation(o));
  const draft = builder.build();
  // Contract calls need a dry run first; plain payments don't.
  const tx = draft.operations[0].type === 'invokeHostFunction' ? await server.prepareTransaction(draft) : draft;
  tx.sign(who);
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR') throw new Error(`${what}: ${JSON.stringify(sent.errorResult)}`);
  for (let i = 0; i < 60; i++) {
    const got = await server.getTransaction(sent.hash);
    if (got.status === 'SUCCESS') {
      console.log(`${what}\n  https://stellar.expert/explorer/testnet/tx/${sent.hash}`);
      log.push({ what, tx: sent.hash });
      return { value: got.returnValue, tx: sent.hash };
    }
    if (got.status === 'FAILED') throw new Error(`${what} failed: ${sent.hash}`);
    await sleep(1000);
  }
  throw new Error(`${what}: no answer from testnet for ${sent.hash}`);
}

const people = {};
for (const role of ['issuer', 'reviewer', 'investor', 'secretary', 'northgate', 'alder', 'birch']) {
  people[role] = Keypair.random();
  await server.requestAirdrop(people[role].publicKey());
}
const { issuer, reviewer, investor, secretary, northgate, alder, birch } = people;
const owners = [northgate, alder, birch];
const address = (k) => new Address(k.publicKey()).toScVal();

const upload = await send(investor, 'Upload the contract code', Operation.uploadContractWasm({ wasm }));
const made = await send(investor, 'Create the contract', Operation.createCustomContract({
  address: new Address(investor.publicKey()), wasmHash: scValToNative(upload.value),
}));
const contract = scValToNative(made.value);
const call = (who, what, fn, ...args) => send(who, what, Operation.invokeContractFunction({ contract, function: fn, args }));

// Our own test dollar. It is NOT real USDC and is worth nothing. Any Stellar token works the same way.
const dollar = new Asset('TESTUSD', issuer.publicKey());
for (const k of [investor, northgate, reviewer]) await send(k, 'Accept test dollars', Operation.changeTrust({ asset: dollar }));
await send(issuer, 'Give the investor 3,000 test dollars', Operation.payment({ destination: investor.publicKey(), asset: dollar, amount: '3000' }));
await send(issuer, 'Let contracts use the test dollar', Operation.createStellarAssetContract({ asset: dollar }));
const token = dollar.contractId(Networks.TESTNET);
const dollars = (n) => nativeToScVal(BigInt(n) * 10_000_000n, { type: 'i128' });


const cases = [];
for (const [name, title] of [['hidden', 'A hidden 27% owner'], ['open', 'Nobody above 25%']]) {
  const local = EXAMPLES[name];
  // A fresh set of companies per case. `ids` maps the example's 1, 2, 3 to the contract's IDs.
  const ids = [];
  for (const o of owners) {
    ids.push(scValToNative((await call(o, `${title}: add a company`, 'add_company', address(o), address(secretary), address(o))).value));
  }
  const turkey = COUNTRIES.TR;
  const plain = Object.fromEntries(Object.entries(local).map(([k, v]) => [k, v.lines]));
  const { cleared } = lookThrough({ registers: plain, target: 1, ...turkey });
  const input = await witness({ slots: [1, 2, 3], registers: local, ...turkey, cleared });
  for (let i = 0; i < 3; i++) {
    const holders = pad(local[i + 1].lines).map((l) => (l.company ? ids[l.company - 1] : 0));
    await call(secretary, `${title}: sign a register`, 'sign_register', u32(ids[i]), word(input.commitment[i]), list(holders));
  }
  const deadline = Math.floor(Date.now() / 1000) + 86_400;
  const opened = await call(investor, `${title}: lock 1,000 test dollars and a 10 dollar fee`, 'open_case', address(investor), u32(ids[0]), u32(turkey.code),
    new Address(token).toScVal(), dollars(1000), dollars(10), address(reviewer), nativeToScVal(BigInt(deadline), { type: 'u64' }));
  const id = scValToNative(opened.value);
  for (let i = 0; i < 3; i++) await call(owners[i], `${title}: a company agrees`, 'consent', u32(id), u32(ids[i]));
  const { proof } = await prove(input, 'keys/lookthrough.wasm', 'keys/lookthrough.zkey');
  const end = await call(reviewer, `${title}: settle with the proof`, 'settle', u32(id), list(ids), nativeToScVal(cleared), proofArg(encodeProof(proof)));
  cases.push({ title, country: 'Turkey', case: id, status: cleared ? 'cleared, 1,000 to the company, 10 to the reviewer' : 'stopped, 1,000 back to the investor, 10 to the reviewer', tx: end.tx });
}
await globalThis.curve_bn128?.terminate();

mkdirSync('site', { recursive: true });
writeFileSync('site/deployment.json', JSON.stringify({ network: 'testnet', contract, token, at: new Date().toISOString(), cases, transactions: log }, null, 2) + '\n');
writeFileSync('docs/EVIDENCE.md', `# Testnet evidence\n\nContract: https://stellar.expert/explorer/testnet/contract/${contract}\n\n` +
  log.map((l) => `- [${l.what}](https://stellar.expert/explorer/testnet/tx/${l.tx})`).join('\n') + '\n');
console.log(`\nContract: ${contract}\nSaved site/deployment.json and docs/EVIDENCE.md`);
