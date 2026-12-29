// The same check in plain numbers. Used by the demo page, and by the tests as an independent check on the proof.
export const FULL = 10_000n;
export const MAX_DEPTH = 4;
export const PROPORTIONAL = 0;
export const INDIA = 1;
export const MAJORITY = 2;

/**
 * registers: { [companyId]: [{ company?: id, person?: number, stake: basis points }] }
 * Returns every path from the target to a person, each person's total (100% = 1e16), and the answer.
 */
export function lookThrough({ registers, target, limitBps, inclusive = true, rule = PROPORTIONAL }) {
  const paths = [];
  const involved = new Set();
  // `share` is a fraction of the target, out of 1e16.
  const walk = (id, share, depth, trail) => {
    if (!registers[id]) throw new Error('No register for company ' + id);
    involved.add(id);
    for (const line of registers[id]) {
      const counted =
        rule !== PROPORTIONAL && depth > 1 ? (line.stake > 5000 ? share : 0n) : (share * BigInt(line.stake)) / FULL;
      if (line.company) {
        if (depth === MAX_DEPTH) throw new Error('TooDeep');
        walk(line.company, counted, depth + 1, [...trail, line.company]);
      } else {
        paths.push({ person: line.person, weight: counted, trail });
      }
    }
  };
  walk(target, 10n ** 16n, 1, []);
  const totals = new Map();
  const indirect = new Map();
  for (const p of paths) {
    totals.set(p.person, (totals.get(p.person) ?? 0n) + p.weight);
    if (p.trail.length) indirect.set(p.person, (indirect.get(p.person) ?? 0n) + p.weight);
  }
  const limit = BigInt(limitBps) * 10n ** 12n;
  const over = [...totals].filter(
    ([who, t]) => (inclusive ? t >= limit : t > limit) && (rule !== INDIA || (indirect.get(who) ?? 0n) > 0n),
  );
  const invalid = [...involved].filter((id) => !isValid(registers[id]));
  return { paths, totals, over, invalid, cleared: paths.length > 0 && !over.length && !invalid.length };
}

export function isValid(lines) {
  const people = lines.filter((l) => !l.company && l.person).map((l) => l.person);
  return (
    new Set(people).size === people.length &&
    lines.every((l) => l.stake <= 10_000 && (l.company || l.person || l.stake === 0)) &&
    lines.reduce((s, l) => s + l.stake, 0) === 10_000
  );
}
