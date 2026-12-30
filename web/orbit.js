// Draws a company structure as a small star system. Everything depends only on the time given, so the page and the video
// share it. The target is the star, companies are planets, people are the points on the outer orbit.
const TAU = Math.PI * 2;
export const INK = { gold: '255,221,87', violet: '139,116,255', lilac: '201,192,255', alarm: '255,92,122', pass: '94,234,190', night: '9,6,26' };
const rgba = (c, a) => `rgba(${c},${Math.max(0, Math.min(1, a))})`;
const mod = (a) => ((a % TAU) + TAU) % TAU;

let seed = 11;
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff), seed / 0x7fffffff);
const STARS = Array.from({ length: 420 }, () => ({ x: rnd(), y: rnd(), z: 0.25 + rnd() ** 2, p: rnd() * TAU, c: rnd() }));

export function sky(ctx, W, H, t, drift = 1) {
  const s = Math.max(W, H);
  for (const [x, y, r, c, a] of [[0.78, 0.2, 0.62, '74,40,190', 0.42], [0.12, 0.85, 0.55, '120,38,140', 0.24], [0.55, 0.55, 0.4, '40,60,190', 0.18]]) {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * s);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  for (const k of STARS) {
    const x = (((k.x - t * 0.0022 * k.z * drift) % 1) + 1) % 1;
    const a = (0.35 + 0.35 * Math.sin(t * 1.3 + k.p)) * k.z;
    ctx.fillStyle = rgba(k.c > 0.86 ? INK.gold : k.c > 0.5 ? INK.lilac : '255,255,255', a);
    const d = (k.z * s) / 900;
    ctx.beginPath();
    ctx.arc(x * W, k.y * H, d, 0, TAU);
    ctx.fill();
  }
}

/** Places everything. structure comes from read(); result from lookThrough(). */
export function layout({ slots, registers, people }, names, result) {
  const level = { [slots[0]]: 0 };
  for (const id of slots) for (const l of registers[id]) if (l.company) level[l.company] = Math.max(level[l.company] ?? 0, level[id] + 1);
  const deep = Math.max(...Object.values(level));
  const nodes = [{ key: 'c' + slots[0], kind: 'target', name: names[slots[0] - 1], ring: 0, angle: 0 }];
  const links = [];
  const cos = slots.slice(1);
  cos.forEach((id, i) => nodes.push({
    number: id,
    key: 'c' + id, kind: 'company', name: names[id - 1], angle: mod(Math.PI * 1.16 + (i * TAU) / cos.length * 0.84),
    ring: 0.36 + (deep > 1 ? ((level[id] - 1) / deep) * 0.34 : 0.18),
  }));
  const at = (key) => nodes.find((n) => n.key === key);
  const totals = result.totals, over = new Set(result.over.map(([p]) => p));
  const folk = new Map();
  for (const id of slots) for (const l of registers[id]) {
    if (!l.stake) continue;
    const from = l.company ? 'c' + l.company : 'p' + l.person;
    links.push({ from, to: 'c' + id, stake: l.stake / 10000 });
    if (!l.company) folk.set(l.person, [...(folk.get(l.person) ?? []), 'c' + id]);
  }
  // People sit near what they hold; people holding only the target fill the widest gaps.
  const placed = [], loose = [];
  for (const [id, holds] of folk) {
    const v = holds.map(at).filter((n) => n.ring).reduce(([x, y], n) => [x + Math.cos(n.angle), y + Math.sin(n.angle)], [0, 0]);
    const p = { key: 'p' + id, kind: 'person', name: people[id], ring: 1, total: Number(totals.get(id) ?? 0n) / 1e16, over: over.has(id) };
    if (Math.hypot(...v) < 0.05) loose.push(p);
    else placed.push({ ...p, angle: mod(Math.atan2(v[1], v[0])) });
  }
  const least = (TAU / Math.max(1, folk.size)) * 0.82;
  const relax = () => {
    for (let n = 0; n < 60; n++) {
      placed.sort((a, b) => a.angle - b.angle);
      placed.forEach((a, i) => {
        const b = placed[(i + 1) % placed.length];
        const gap = mod(b.angle - a.angle);
        if (a !== b && gap < least) { a.angle = mod(a.angle - (least - gap) / 2); b.angle = mod(b.angle + (least - gap) / 2); }
      });
    }
  };
  relax();
  for (const p of loose) {
    placed.sort((a, b) => a.angle - b.angle);
    let best = [TAU, 0];
    if (placed.length) best = placed.map((a, i) => [placed.length === 1 ? TAU : mod(placed[(i + 1) % placed.length].angle - a.angle), a.angle]).sort((a, b) => b[0] - a[0])[0];
    placed.push({ ...p, angle: mod(best[1] + best[0] / 2) });
  }
  relax();
  nodes.push(...placed);
  // Links that carry an owner over the limit
  const hot = new Set();
  const follow = (key) => links.filter((l) => l.from === key).forEach((l) => { hot.add(l); follow(l.to); });
  placed.filter((p) => p.over).forEach((p) => follow(p.key));
  links.forEach((l) => (l.hot = hot.has(l)));
  return { nodes, links, cleared: result.cleared };
}

const pct = (x) => `${Math.round(x * 10000) / 100}%`;

/**
 * o: cx, cy, r (outer orbit), spin, tilt, size (text), seal 0..1 (what Stellar sees), glow 0..1 (hidden owner lit),
 * show(node) and link(link) give 0..1, stakes 0..1, verdict 0..1
 */
export function system(ctx, m, t, o) {
  const { cx, cy, r, spin = 0, tilt = 0.46, size = 14, seal = 0, glow = 1, stakes = 0, verdict = 1, font = 'SG,sans-serif' } = o;
  const show = o.show ?? (() => 1), link = o.link ?? (() => 1);
  const open = 1 - seal;
  const pos = {};
  for (const n of m.nodes) {
    const a = n.angle + spin, z = Math.sin(a) * n.ring;
    pos[n.key] = { x: cx + Math.cos(a) * n.ring * r, y: cy + z * r * tilt, z, near: 1 + z * 0.22 };
  }
  // Dotted orbits
  for (const ring of [...new Set(m.nodes.map((n) => n.ring))].filter(Boolean)) {
    const a = ring === 1 ? open : 1;
    const count = Math.round(130 * ring);
    for (let i = 0; i < count; i++) {
      const q = (i / count) * TAU + spin * 0.6;
      const lit = 0.16 + 0.34 * Math.max(0, Math.cos(q - t * 0.7)) ** 6;
      ctx.fillStyle = rgba(INK.lilac, lit * a);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(q) * ring * r, cy + Math.sin(q) * ring * r * tilt, r * 0.0036 * (1 + Math.sin(q) * 0.3), 0, TAU);
      ctx.fill();
    }
  }
  // Shareholdings, as streams running towards the company they hold
  for (const l of m.links) {
    const A = pos[l.from], B = pos[l.to];
    const person = l.from[0] === 'p';
    const k = link(l) * (person ? open : 1);
    if (k <= 0.003) continue;
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2 - r * 0.1;
    const at = (u) => [(1 - u) ** 2 * A.x + 2 * u * (1 - u) * mx + u * u * B.x, (1 - u) ** 2 * A.y + 2 * u * (1 - u) * my + u * u * B.y];
    const hot = l.hot ? glow * open : 0;
    ctx.lineWidth = r * (0.0022 + l.stake * 0.009) * (1 + hot * 0.6);
    const g = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
    const c = hot > 0.5 ? INK.alarm : INK.violet;
    g.addColorStop(0, rgba(c, 0.25 * k + hot * 0.55 * k));
    g.addColorStop(1, rgba(hot > 0.5 ? INK.gold : c, 0.55 * k + hot * 0.4 * k));
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.quadraticCurveTo(mx, my, ...at(1));
    ctx.stroke();
    const beads = 2 + Math.round(l.stake * 6);
    for (let i = 0; i < beads; i++) {
      const u = (t * (0.16 + hot * 0.2) + i / beads) % 1;
      const [x, y] = at(u);
      ctx.fillStyle = rgba(hot > 0.5 ? INK.gold : '255,255,255', Math.sin(u * Math.PI) * 0.9 * k);
      ctx.beginPath();
      ctx.arc(x, y, r * (0.0045 + hot * 0.003), 0, TAU);
      ctx.fill();
    }
    if (stakes > 0) {
      const [x, y] = at(0.5);
      text(ctx, pct(l.stake), x, y, size * 0.95, rgba(hot > 0.5 ? INK.gold : INK.lilac, stakes * k * (person ? open : 1 - seal)), 700, font);
    }
  }
  const halo = (x, y, d, c, a) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, d);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.35, rgba(c, a * 0.28));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - d, y - d, d * 2, d * 2);
  };
  for (const n of [...m.nodes].sort((a, b) => pos[a.key].z - pos[b.key].z)) {
    const p = pos[n.key];
    const k = show(n) * (n.kind === 'person' ? open : 1);
    if (k <= 0.003) continue;
    if (n.kind === 'target') {
      const c = verdict > 0.5 ? (m.cleared ? INK.pass : INK.alarm) : INK.gold;
      const beat = 1 + 0.05 * Math.sin(t * 2.4);
      halo(p.x, p.y, r * 0.42 * beat, verdict > 0.5 ? c : INK.gold, 0.5 * k);
      halo(p.x, p.y, r * 0.17, '255,255,255', 0.95 * k);
      ctx.strokeStyle = rgba('255,255,255', 0.5 * k);
      ctx.lineWidth = r * 0.003;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        ctx.beginPath();
        ctx.moveTo(p.x - dx * r * 0.26 * beat, p.y - dy * r * 0.26 * beat);
        ctx.lineTo(p.x + dx * r * 0.26 * beat, p.y + dy * r * 0.26 * beat);
        ctx.stroke();
      }
      text(ctx, seal > 0.5 ? 'Company 1' : n.name, p.x, p.y + r * 0.15, size * 1.2, rgba('255,255,255', k), 750, font);
      if (verdict > 0) text(ctx, m.cleared ? 'Clear' : 'Stopped', p.x, p.y + r * 0.15 + size * 1.45, size * 1.1, rgba(c, k * verdict), 750, font);
    } else if (n.kind === 'company') {
      const d = r * 0.05 * p.near;
      halo(p.x, p.y, d * 3.4, INK.violet, 0.5 * k);
      const g = ctx.createRadialGradient(p.x - d * 0.4, p.y - d * 0.4, d * 0.1, p.x, p.y, d);
      g.addColorStop(0, rgba('232,226,255', k));
      g.addColorStop(0.5, rgba(INK.violet, k));
      g.addColorStop(1, rgba('48,28,128', k));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, d, 0, TAU);
      ctx.fill();
      if (seal > 0) {
        // A closed shell: the register is sealed
        ctx.lineWidth = d * 0.13;
        for (let i = 0; i < 6; i++) {
          const q = t * 0.6 + (i * TAU) / 6;
          ctx.strokeStyle = rgba(INK.gold, seal * k * 0.95);
          ctx.beginPath();
          ctx.arc(p.x, p.y, d * (1.45 + (1 - seal) * 1.4), q, q + TAU / 8);
          ctx.stroke();
        }
      }
      text(ctx, seal > 0.5 ? `Company ${n.number}` : n.name, p.x, p.y + d * 1.6 + size * 0.95, size, rgba('255,255,255', k), 700, font);
      if (seal > 0) text(ctx, 'Register sealed', p.x, p.y + d * 1.6 + size * 2.15, size * 0.85, rgba(INK.gold, seal * k), 500, font);
    } else {
      const hot = n.over ? glow : 0;
      const d = r * (0.015 + 0.016 * hot) * p.near;
      halo(p.x, p.y, d * (4 + 3 * hot), hot > 0.5 ? INK.alarm : INK.lilac, (0.4 + 0.4 * hot) * k);
      ctx.fillStyle = rgba(hot > 0.5 ? '255,226,232' : '236,232,255', k);
      ctx.beginPath();
      ctx.arc(p.x, p.y, d, 0, TAU);
      ctx.fill();
      if (hot > 0) {
        const u = (t * 0.6) % 1;
        ctx.strokeStyle = rgba(INK.alarm, (1 - u) * hot * k);
        ctx.lineWidth = r * 0.004;
        ctx.beginPath();
        ctx.arc(p.x, p.y, d + u * r * 0.1, 0, TAU);
        ctx.stroke();
      }
      const up = p.z < 0 ? -1 : 1;
      const y = p.y + up * (d + size * 1.05);
      text(ctx, n.name, p.x, y, size * (1 + hot * 0.15), rgba(hot > 0.5 ? '255,255,255' : INK.lilac, k), hot > 0.5 ? 750 : 500, font);
      if (hot > 0.02) text(ctx, pct(n.total), p.x, y + up * size * 1.4, size * 1.35, rgba(INK.alarm, k * hot), 800, font);
    }
  }
  return pos;
}

export function text(ctx, s, x, y, size, color, weight = 500, font = 'SG,sans-serif', align = 'center') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const a = Number(color.slice(color.lastIndexOf(',') + 1, -1));
  if (a <= 0.003) return;
  ctx.strokeStyle = rgba(INK.night, a * 0.75);
  ctx.lineWidth = size * 0.28;
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
