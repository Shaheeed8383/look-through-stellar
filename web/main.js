import { Buffer } from 'buffer';
import * as snarkjs from 'snarkjs';
import { COUNTRIES } from '../lib/countries.js';
import { lookThrough } from '../lib/model.js';
import { readCase } from '../lib/live.js';
import { newSalt, prove, witness } from '../lib/prove.js';
import { N, read } from '../lib/structure.js';
import { layout, sky, system } from './orbit.js';

globalThis.Buffer ??= Buffer;
const $ = (id) => document.getElementById(id);
const MAX = 6;
const start = () => [
  { name: 'Northgate Foods', lines: [['Alder Holdings', 3000], ['Birch Holdings', 2000], ['J. Park', 2400], ['L. Costa', 2400], ['D. Yilmaz', 200]] },
  { name: 'Alder Holdings', lines: [['Mr X', 6000], ['R. Mehta', 4000]] },
  { name: 'Birch Holdings', lines: [['Mr X', 4500], ['S. Okafor', 5500]] },
].map((c) => ({ ...c, lines: c.lines.map(([holder, stake]) => ({ holder, stake })) }));
let companies = start();
let round = 0; // goes up on every change, so a slow proof can't describe old numbers

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const pct = (bps) => (bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '%';
const share = (t) => (Number(t) / 1e14).toLocaleString('en-IN', { maximumFractionDigits: 4 }) + '%';
const country = () => COUNTRIES[$('law').value];
const limitText = (c) => (c.inclusive ? `${pct(c.limitBps)} or more` : `More than ${pct(c.limitBps)}`);
const check = (s, c) => lookThrough({ registers: s.registers, target: 1, ...c });

function sheet(c, i) {
  const rows = c.lines.map((l, k) => `<tr><td><input class="who" type="text" list="companies" value="${esc(l.holder)}" data-c="${i}" data-l="${k}" data-f="holder" aria-label="Holder ${k + 1} of ${esc(c.name)}" autocomplete="off"></td><td><input type="number" min="0" max="100" step="any" value="${l.stake / 100}" data-c="${i}" data-l="${k}" data-f="stake" aria-label="Share of ${esc(l.holder || 'holder ' + (k + 1))} in ${esc(c.name)}, percent"> %</td></tr>`);
  return `<section class="sheet"><h2><label>${i ? 'Company' : 'Company being checked'}<input class="who name" type="text" value="${esc(c.name)}" data-c="${i}" data-f="name" autocomplete="off"></label></h2>
<table><tbody>${rows.join('')}</tbody><tfoot><tr id="sum${i}"></tr></tfoot></table>
<div class="tools"><button class="small" data-do="line" data-c="${i}"${c.lines.length >= MAX ? ' disabled' : ''}>Add holder</button>${i ? `<button class="small" data-do="drop" data-c="${i}">Remove company</button>` : ''}</div></section>`;
}

function draw() {
  $('uppers').innerHTML = companies.map((c, i) => (i ? sheet(c, i) : '')).join('');
  $('target').innerHTML = sheet(companies[0], 0);
  $('add').disabled = companies.length >= N;
  answer();
}

function answer() {
  round++;
  $('proof').hidden = true;
  $('companies').innerHTML = companies.slice(1).map((c) => `<option value="${esc(c.name)}">`).join('');
  companies.forEach((c, i) => {
    const sum = c.lines.reduce((s, l) => s + l.stake, 0);
    $('sum' + i).className = sum === 10000 ? '' : 'bad';
    $('sum' + i).innerHTML = `<th scope="row">${sum === 10000 ? 'Total' : 'Must be 100%'}</th><td>${pct(sum)}</td>`;
  });
  const c = country();
  $('lawNote').innerHTML = `${limitText(c)}. ${c.rule === 1 ? 'A holding through another company counts in full if the person owns over half of that company.' : 'Shares are multiplied along each chain.'} <a href="${c.url}" target="_blank" rel="noopener">${c.law}</a>`;
  const s = read(companies);
  $('prove').disabled = $('lie').disabled = !!s.problem;
  $('comparison').hidden = !!s.problem;
  if (!s.problem) map = layout(s, companies.map((x) => x.name), check(s, c));
  if (s.problem) {
    $('verdict').className = 'verdict';
    $('verdict').innerHTML = `<strong>Fix this first</strong><p>${esc(companies[s.at].name || 'Unnamed company')}: ${esc(s.problem)}</p>`;
    $('detail').textContent = 'No proof can be made from a broken register.';
    return;
  }
  const r = check(s, c);
  $('verdict').className = 'verdict ' + (r.cleared ? 'yes' : 'no');
  $('verdict').innerHTML = r.cleared
    ? `<strong>Clear</strong><p>Nobody reaches the limit. The money goes to ${esc(companies[0].name)}.</p>`
    : '<strong>Stopped</strong><p>Somebody reaches the limit. The money goes back to the investor.</p>';
  const top = r.over.length ? r.over : [...r.totals].sort((a, b) => (b[1] > a[1] ? 1 : -1)).slice(0, 1);
  $('detail').innerHTML = `<p>${r.over.length ? 'Reaches the limit' : 'Largest holding'}</p>` + top.map(([who, t]) => `<p class="big">${esc(s.people[who])}: ${share(t)}</p>`).join('') + '<p>Only the reviewer sees this. Stellar sees just the answer.</p>';
  $('compare').innerHTML = Object.values(COUNTRIES).map((k) => {
    const x = check(s, k);
    return `<tr><th scope="row">${k.name}</th><td>${limitText(k)}</td><td class="${x.cleared ? 'pass' : 'bad'}">${x.cleared ? 'Clear' : 'Stopped'}</td><td>${x.over.map(([w, t]) => `${esc(s.people[w])} ${share(t)}`).join(', ') || 'Nobody'}</td></tr>`;
  }).join('');
  redraw();
}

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
  const names = companies.map((x) => x.name);
  const box = $('proof');
  const buttons = [$('prove'), $('lie')];
  buttons.forEach((b) => (b.disabled = true));
  box.hidden = false;
  box.textContent = 'Working. This takes a few seconds.';
  let html;
  try {
    const [wasm, zkey, vk] = await getKeys();
    const c = country();
    const s = read(companies);
    const { cleared } = check(s, c);
    const registers = Object.fromEntries(Object.entries(s.registers).map(([k, lines]) => [k, { lines, salt: newSalt() }]));
    const input = await witness({ slots: s.slots, registers, ...c, cleared: lie ? !cleared : cleared });
    const began = performance.now();
    try {
      const { proof, publicSignals } = await prove(input, wasm, zkey);
      const ok = await snarkjs.groth16.verify(JSON.parse(new TextDecoder().decode(vk)), publicSignals, proof);
      html = `<p class="big">${ok ? 'Proof made and checked' : 'Proof failed'}</p><p>${((performance.now() - began) / 1000).toFixed(1)} seconds. These register fingerprints are what Stellar would see:</p>` +
        s.slots.map((id, i) => `<p>${esc(names[id - 1])}: ${BigInt(publicSignals[i]).toString(16).slice(0, 16)}…</p>`).join('');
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

// The star map
const SEEN = {
  all: 'The reviewer opens every register once, finds each person across all the companies, and makes the proof.',
  stellar: 'Stellar sees which company holds which, a sealed fingerprint of each register, and the answer. Companies are only numbers there, with no people and no percentages.',
};
let map = null;
let odd = false;
let seal = 0, wanted = 0, spin = 0, last = 0;
const still = matchMedia('(prefers-reduced-motion: reduce)');
function size(canvas) {
  const d = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return [ctx, w, h];
}
function frame(ms) {
  const t = still.matches ? 4 : ms / 1000, step = Math.min(0.05, t - last || 0);
  last = t;
  spin = still.matches ? 0 : spin + step * 0.07;
  seal = still.matches ? wanted : seal + (wanted - seal) * Math.min(1, step * 4);
  if (still.matches || (odd = !odd)) sky(...size($('sky')), t);
  const box = $('orbit').getBoundingClientRect();
  if (map && box.bottom > 0 && box.top < innerHeight) {
    const [ctx, w, h] = size($('orbit'));
    const wide = innerWidth > 900;
    const inner = Math.min(w, 1200);
    const r = wide ? Math.min(inner * 0.3, h * 0.56) : w * 0.4;
    system(ctx, map, t, { cx: wide ? w / 2 + inner * 0.2 : w / 2, cy: h * (wide ? 0.5 : 0.5), r, tilt: wide ? 0.62 : 0.92, spin: wide ? spin : spin + 1.25, seal, size: wide ? 15 : 12.5, stakes: wide ? 0.9 : 0 });
  }
  if (!still.matches) requestAnimationFrame(frame);
}
const redraw = () => still.matches && requestAnimationFrame(frame);
document.querySelectorAll('[name=see]').forEach((i) => (i.onchange = () => { wanted = i.value === 'stellar' ? 1 : 0; $('seen').textContent = SEEN[i.value]; redraw(); }));
document.querySelector('[name=see][value=all]').checked = true;
$('seen').textContent = SEEN.all;
addEventListener('resize', redraw);
still.addEventListener('change', () => requestAnimationFrame(frame));

const STORY = {
  cleared: (c) => `Nobody reaches the limit. ${money(c.amount)} went to the company and ${money(c.fee)} to the reviewer.`,
  stopped: (c) => `Somebody reaches the limit. ${money(c.amount)} went back to the investor and ${money(c.fee)} to the reviewer.`,
  open: () => 'Waiting for a proof.',
  cancelled: () => 'No proof came in time. The investor got everything back.',
};
const money = (n) => (Number(n) / 1e7).toLocaleString('en-IN') + ' test dollars';
const link = (kind, id, text) => `<a href="https://stellar.expert/explorer/testnet/${kind}/${id}" target="_blank" rel="noopener">${text}</a>`;
let deployment = null;
const live = {};

async function onchain() {
  try {
    deployment = globalThis.LOOK_DEPLOYMENT ?? (await (await fetch('deployment.json')).json());
  } catch { /* not deployed yet */ }
  const box = $('onchain');
  if (!deployment) {
    box.innerHTML = '<p>Not deployed yet. The README says how to put it on testnet.</p>';
    return;
  }
  const d = deployment;
  box.innerHTML = `<p>These two cases ran on the real contract with free test money. The answers below are read from Stellar each time this page opens.</p><p>${link('contract', d.contract, 'See the contract')}</p>` +
    d.cases.map((c, i) => `<article class="sheet case"><h3>${esc(c.title)}</h3><p id="case${i}">Asking Stellar…</p><p>${link('tx', c.tx, 'See the payment')}</p></article>`).join('');
  await Promise.all(d.cases.map(async (c, i) => {
    try {
      const got = (live[i] = await readCase(d.contract, c.case));
      $('case' + i).innerHTML = `<b class="${got.status === 'cleared' ? 'pass' : 'bad'}">${got.status[0].toUpperCase() + got.status.slice(1)}</b>. ${STORY[got.status](got)}`;
      $('case' + i).insertAdjacentHTML('afterend', `<p><button class="small" data-do="print" data-c="${i}">Print the certificate</button></p>`);
    } catch (e) {
      console.warn(e);
      $('case' + i).textContent = "Stellar testnet didn't answer. Reload the page, or use the link below.";
    }
  }));
}

function certificate(i) {
  const c = live[i], rule = Object.values(COUNTRIES).find((k) => k.code === c.country), d = deployment;
  const row = (a, b) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`;
  $('certificate').innerHTML = `<h1>Ownership check</h1><p><b>Stellar testnet sample. Not a legal document.</b></p><table>` +
    row('Result', c.status === 'cleared' ? 'Clear: nobody reaches the limit' : 'Stopped: somebody reaches the limit') +
    row('Company checked', 'No. ' + c.target + ' in the contract') +
    row('Rule', `${rule.name}, ${limitText(rule).toLowerCase()}. ${rule.law}${rule.method === 'assumed' ? '. Shares multiplied along each chain, which is our assumption' : ''}`) +
    row('Companies looked through', c.companies.map((id, k) => `No. ${id}, register version ${c.versions[k]}`).join('<br>')) +
    row('Still valid', c.status !== 'cleared' ? 'Not applicable' : c.clear ? 'Yes, no register has changed since' : 'No, a register has changed since') +
    row('Read from Stellar on', new Date().toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' })) +
    row('Contract', d.contract) + row('Case', d.cases[i].case) + row('Transaction', d.cases[i].tx) +
    '</table><p>The proof covers shares only. No shareholder names or percentages are held on Stellar.</p>';
  print();
}

$('law').innerHTML = Object.entries(COUNTRIES).map(([k, c]) => `<option value="${k}">${c.name}</option>`).join('');
$('law').value = 'TR';
$('law').onchange = answer;
$('one').onclick = () => { companies = start(); companies[2].lines[0].holder = 'M. Silva'; draw(); };
$('reset').onclick = () => { companies = start(); draw(); };
$('blank').onclick = () => { companies = [{ name: 'My company', lines: [{ holder: '', stake: 0 }, { holder: '', stake: 0 }] }]; draw(); document.querySelector('#target input').select(); };
$('add').onclick = () => {
  let n = companies.length;
  while (companies.some((c) => c.name === 'Company ' + n)) n++;
  companies.push({ name: 'Company ' + n, lines: [{ holder: '', stake: 0 }, { holder: '', stake: 0 }] });
  draw();
};
$('prove').onclick = () => run(false);
$('lie').onclick = () => run(true);
// YouTube loads only after a press. Without JavaScript the picture is a plain link.
$('play').onclick = (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || location.protocol === 'file:') return;
  e.preventDefault();
  const f = document.createElement('iframe');
  f.src = 'https://www.youtube-nocookie.com/embed/07d_05sIrp8?autoplay=1&rel=0';
  f.title = 'Look-Through video';
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  f.allowFullscreen = true;
  f.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube refuses to play without it
  $('film').replaceChildren(f);
};
document.addEventListener('click', (e) => {
  const { do: what, c } = e.target.dataset ?? {};
  if (what === 'line') { companies[c].lines.push({ holder: '', stake: 0 }); draw(); }
  if (what === 'drop') { companies.splice(c, 1); draw(); }
  if (what === 'print') certificate(c);
});
document.addEventListener('input', (e) => {
  const { c, l, f } = e.target.dataset ?? {};
  if (f === undefined) return;
  if (f === 'name') {
    // Renaming a company keeps its links.
    const old = companies[c].name.trim().toLowerCase();
    companies.forEach((x, i) => x.lines.forEach((line, k) => {
      if (old && line.holder.trim().toLowerCase() === old) {
        line.holder = e.target.value;
        document.querySelector(`[data-c="${i}"][data-l="${k}"][data-f="holder"]`).value = e.target.value;
      }
    }));
    companies[c].name = e.target.value;
  } else companies[c].lines[l][f] = f === 'stake' ? Math.round(Number(e.target.value) * 100) : e.target.value;
  answer();
});
draw();
onchain();
document.fonts.ready.then(() => requestAnimationFrame(frame));
