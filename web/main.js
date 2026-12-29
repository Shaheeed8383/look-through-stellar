import { Buffer } from 'buffer';
import * as snarkjs from 'snarkjs';
import { COUNTRIES } from '../lib/countries.js';
import { lookThrough } from '../lib/model.js';
import { newSalt, problem, prove, witness } from '../lib/prove.js';

globalThis.Buffer ??= Buffer;
const $ = (id) => document.getElementById(id);
const NAMES = { 1: 'Northgate Foods', 2: 'Alder Holdings', 3: 'Birch Holdings' };
const PEOPLE = { 777: 'Mr X', 11: 'R. Mehta', 12: 'S. Okafor', 13: 'J. Park', 14: 'L. Costa', 15: 'D. Yilmaz', 16: 'M. Silva' };
const start = () => ({
  2: [{ person: 777, stake: 6000 }, { person: 11, stake: 4000 }],
  3: [{ person: 777, stake: 4500 }, { person: 12, stake: 5500 }],
  1: [{ company: 2, stake: 3000 }, { company: 3, stake: 2000 }, { person: 13, stake: 2400 }, { person: 14, stake: 2400 }, { person: 15, stake: 200 }],
});
let regs = start();
let round = 0; // goes up on every change, so a slow proof can't describe old numbers

const pct = (bps) => (bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '%';
const share = (t) => (Number(t) / 1e14).toLocaleString('en-IN', { maximumFractionDigits: 4 }) + '%';
const country = () => COUNTRIES[$('law').value];
const limitText = (c) => (c.inclusive ? `${pct(c.limitBps)} or more` : `More than ${pct(c.limitBps)}`);
const check = (c) => lookThrough({ registers: regs, target: 1, ...c });
const firstProblem = () => [2, 3, 1].map((id) => [id, problem(regs[id])]).find(([, p]) => p);

function sheet(id) {
  const sum = regs[id].reduce((s, l) => s + l.stake, 0);
  const rows = regs[id].map((l, i) => {
    const name = l.company ? NAMES[l.company] : PEOPLE[l.person];
    return `<tr><td>${l.company ? `<span class="co">${name}</span>` : name}</td><td><input type="number" min="0" max="100" step="any" value="${l.stake / 100}" data-c="${id}" data-i="${i}" aria-label="${name}'s share of ${NAMES[id]}, percent"> %</td></tr>`;
  });
  $('c' + id).innerHTML = `<h2>Who owns ${NAMES[id]}</h2><table><tbody>${rows.join('')}</tbody><tfoot><tr class="${sum === 10000 ? '' : 'bad'}"><th scope="row">${sum === 10000 ? 'Total' : 'Must be 100%'}</th><td>${pct(sum)}</td></tr></tfoot></table>`;
}

function answer() {
  round++;
  $('proof').hidden = true;
  const c = country();
  $('lawNote').innerHTML = `${limitText(c)}. ${c.rule === 1 ? 'A holding through another company counts in full if the person owns over half of that company.' : 'Shares are multiplied along each chain.'} <a href="${c.url}" target="_blank" rel="noopener">${c.law}</a>`;
  const bad = firstProblem();
  $('prove').disabled = $('lie').disabled = !!bad;
  if (bad) {
    $('verdict').className = 'verdict';
    $('verdict').innerHTML = `<strong>Fix a register</strong><p>${NAMES[bad[0]]}: ${bad[1]}</p>`;
    $('detail').textContent = 'No proof can be made from a broken register.';
    $('compare').innerHTML = '';
    return;
  }
  const r = check(c);
  $('verdict').className = 'verdict ' + (r.cleared ? 'yes' : 'no');
  $('verdict').innerHTML = r.cleared
    ? '<strong>Clear</strong><p>Nobody reaches the limit. The money goes to Northgate.</p>'
    : '<strong>Stopped</strong><p>Somebody reaches the limit. The money goes back to the investor.</p>';
  const top = r.over.length ? r.over : [...r.totals].sort((a, b) => (b[1] > a[1] ? 1 : -1)).slice(0, 1);
  $('detail').innerHTML = `<p>${r.over.length ? 'Reaches the limit' : 'Largest holding'}</p>` + top.map(([who, t]) => `<p class="big">${PEOPLE[who]}: ${share(t)}</p>`).join('') + '<p>Only the reviewer sees this. Stellar sees just the answer.</p>';
  $('compare').innerHTML = Object.values(COUNTRIES).map((k) => {
    const x = check(k);
    return `<tr><th scope="row">${k.name}</th><td>${limitText(k)}</td><td class="${x.cleared ? 'pass' : 'bad'}">${x.cleared ? 'Clear' : 'Stopped'}</td><td>${x.over.map(([w, t]) => `${PEOPLE[w]} ${share(t)}`).join(', ') || 'Nobody'}</td></tr>`;
  }).join('');
}
const draw = () => ([1, 2, 3].forEach(sheet), answer());

// Keys: built into the page for the one-file version, fetched otherwise.
const inline = globalThis.LOOK_KEYS;
const load = async (name) => {
  if (inline) return Uint8Array.from(atob(inline[name]), (ch) => ch.charCodeAt(0));
  const r = await fetch('keys/' + name);
  if (!r.ok) throw new Error('Could not load ' + name);
  return new Uint8Array(await r.arrayBuffer());
};
let keys;
const getKeys = () => (keys ??= Promise.all(['lookthrough.wasm', 'lookthrough.zkey', 'verification_key.json'].map(load)).catch((e) => { keys = null; throw e; }));

async function run(lie) {
  const mine = round;
  const box = $('proof');
  const buttons = [$('prove'), $('lie')];
  buttons.forEach((b) => (b.disabled = true));
  box.hidden = false;
  box.textContent = 'Working. This takes a few seconds.';
  let html;
  try {
    const [wasm, zkey, vk] = await getKeys();
    const c = country();
    const { cleared } = check(c);
    const registers = Object.fromEntries(Object.entries(regs).map(([k, lines]) => [k, { lines, salt: newSalt() }]));
    const input = await witness({ slots: [1, 2, 3], registers, ...c, cleared: lie ? !cleared : cleared });
    const began = performance.now();
    try {
      const { proof, publicSignals } = await prove(input, wasm, zkey);
      const ok = await snarkjs.groth16.verify(JSON.parse(new TextDecoder().decode(vk)), publicSignals, proof);
      html = `<p class="big">${ok ? 'Proof made and checked' : 'Proof failed'}</p><p>${((performance.now() - began) / 1000).toFixed(1)} seconds. These register fingerprints are what Stellar would see:</p>` +
        publicSignals.slice(0, 3).map((s, i) => `<p>${NAMES[i + 1]}: ${BigInt(s).toString(16).slice(0, 16)}…</p>`).join('');
    } catch (e) {
      if (!/Assert Failed/.test(String(e))) throw e;
      html = `<p class="big">No proof possible</p><p>We claimed "${cleared ? 'Stopped' : 'Clear'}", which is false for these registers. The rules don't fit a false answer, so there is nothing to send.</p>`;
    }
  } catch (e) {
    console.error(e);
    html = "<p>The proof didn't run in this browser. Reload the page, or try a current version of Chrome, Edge or Firefox.</p>";
  }
  if (mine === round) {
    box.innerHTML = html;
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function onchain() {
  let d = null;
  try { if (!inline) d = await (await fetch('deployment.json')).json(); } catch { /* not deployed yet */ }
  const link = (kind, id) => `<a href="https://stellar.expert/explorer/testnet/${kind}/${id}" target="_blank" rel="noopener">${id}</a>`;
  $('onchain').innerHTML = d
    ? `<p>Contract: ${link('contract', d.contract)}</p>` + d.cases.map((c) => `<p>${c.title}: ${c.status}. ${link('tx', c.tx)}</p>`).join('')
    : '<p>Not deployed yet. The contract and its tests are ready; the README says how to put it on testnet.</p>';
}

$('law').innerHTML = Object.entries(COUNTRIES).map(([k, c]) => `<option value="${k}">${c.name}</option>`).join('');
$('law').value = 'TR';
$('law').onchange = answer;
$('one').onclick = () => { regs[3][0].person = 16; draw(); };
$('reset').onclick = () => { regs = start(); draw(); };
$('prove').onclick = () => run(false);
$('lie').onclick = () => run(true);
document.addEventListener('change', (e) => {
  const { c, i } = e.target.dataset ?? {};
  if (!c) return;
  regs[c][i].stake = Math.round(Number(e.target.value) * 100);
  sheet(c);
  answer();
});
draw();
onchain();
