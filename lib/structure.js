// Turns what somebody types into registers the proof understands. A holder whose name matches a company is that company.
import { L, N, problem } from './prove.js';

export const clean = (s) => s.trim().replace(/\s+/g, ' ');
const same = (s) => clean(s).toLowerCase();

/**
 * companies: [{ name, lines: [{ holder, stake }] }], target first. Stakes are in basis points.
 * Returns { problem } or { slots, registers, people }: slots is the target first, then each company after all the
 * companies it holds shares in. people maps an ID back to the typed name.
 */
export function read(companies) {
  const fail = (text, at) => ({ problem: text, at });
  const byName = new Map();
  for (const [i, c] of companies.entries()) {
    if (!clean(c.name)) return fail('Give this company a name.', i);
    if (byName.has(same(c.name))) return fail('Two companies have the same name.', i);
    byName.set(same(c.name), i);
  }
  const ids = new Map();
  const people = {};
  const registers = {};
  for (const [i, c] of companies.entries()) {
    const lines = c.lines.filter((l) => clean(l.holder) || l.stake).map((l) => {
      const company = byName.get(same(l.holder));
      if (company !== undefined) return { company: company + 1, stake: l.stake };
      if (!clean(l.holder)) return { person: 0, stake: l.stake };
      if (!ids.has(same(l.holder))) {
        ids.set(same(l.holder), ids.size + 1);
        people[ids.size] = clean(l.holder);
      }
      return { person: ids.get(same(l.holder)), stake: l.stake };
    });
    const linked = lines.filter((l) => l.company).map((l) => l.company);
    if (new Set(linked).size !== linked.length) return fail('The same company appears twice. Combine the lines.', i);
    registers[i + 1] = lines;
  }
  // Order the companies in use, and refuse circles.
  const done = [];
  const path = new Set();
  const visit = (id) => {
    if (path.has(id)) return id;
    if (done.includes(id)) return 0;
    path.add(id);
    for (const l of registers[id]) {
      const loop = l.company ? visit(l.company) : 0;
      if (loop) return loop;
    }
    path.delete(id);
    done.push(id);
    return 0;
  };
  const loop = visit(1);
  if (loop) return fail('This company ends up owning itself. The check needs a chain without circles.', loop - 1);
  const slots = done.reverse();
  for (const id of slots) {
    const p = problem(registers[id]);
    if (p) return fail(p, id - 1);
  }
  const unused = companies.findIndex((_, i) => !slots.includes(i + 1));
  if (unused > 0) return fail(`Nobody lists this company as a holder. Type "${clean(companies[unused].name)}" as a holder in another company, or remove it.`, unused);
  return { slots, registers, people };
}
export { L, N };
