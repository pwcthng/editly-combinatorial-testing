import {
  combinations,
  DONT_CARE,
  tupleKey,
  parseTupleKey,
  type IndexRow,
  type Row,
  type Space,
} from "./model.js";

export interface Suspect {
  tuple: Row;
  t: number;
  failing: number;
  failingTotal: number;
}

function tuplesOf(row: IndexRow, t: number): string[] {
  const params = Array.from({ length: row.length }, (_, i) => i);
  return combinations(params, t).map((combo) =>
    tupleKey(
      combo,
      combo.map((p) => row[p]!),
    ),
  );
}

const isSubTuple = (small: [number, number][], big: [number, number][]) =>
  small.every(([p, v]) => big.some(([q, w]) => p === q && v === w));

export function localize(space: Space, rows: IndexRow[], failed: boolean[], maxT = 3): Suspect[] {
  const failingRows = rows.filter((_, i) => failed[i]);
  if (!failingRows.length) return [];
  const passingRows = rows.filter((_, i) => !failed[i]);

  const suspects: { key: string; t: number; rows: Set<number> }[] = [];
  for (let t = 1; t <= Math.min(maxT, space.size); t++) {
    const passing = new Set(passingRows.flatMap((r) => tuplesOf(r, t)));
    const hits = new Map<string, Set<number>>();
    failingRows.forEach((row, i) => {
      for (const key of tuplesOf(row, t))
        if (!passing.has(key)) hits.set(key, (hits.get(key) ?? new Set()).add(i));
    });
    for (const [key, rowSet] of hits) {
      const pairs = parseTupleKey(key);
      if (suspects.some((s) => isSubTuple(parseTupleKey(s.key), pairs))) continue;
      suspects.push({ key, t, rows: rowSet });
    }
  }

  const byStrength = (a: (typeof suspects)[number], b: (typeof suspects)[number]) =>
    b.rows.size - a.rows.size || a.t - b.t || a.key.localeCompare(b.key);
  const remaining = [...suspects].sort(byStrength);
  const ordered: typeof suspects = [];
  const explained = new Set<number>();
  while (remaining.length) {
    const gain = (s: (typeof suspects)[number]) =>
      [...s.rows].filter((i) => !explained.has(i)).length;
    const best = remaining.reduce((a, b) => (gain(b) > gain(a) ? b : a));
    if (gain(best) === 0) break;
    ordered.push(best);
    best.rows.forEach((i) => explained.add(i));
    remaining.splice(remaining.indexOf(best), 1);
  }
  ordered.push(...remaining);

  return ordered.map((s) => {
    const indices = space.empty();
    for (const [p, v] of parseTupleKey(s.key)) indices[p] = v;
    return {
      tuple: space.toRow(indices),
      t: s.t,
      failing: s.rows.size,
      failingTotal: failingRows.length,
    };
  });
}

export function impliesTrigger(space: Space, tuple: Row, trigger: (row: Row) => boolean): boolean {
  const fixed = space.toIndices(tuple);
  let implies = true;
  const visit = (row: IndexRow, p: number) => {
    if (!implies || !space.consistent(row)) return;
    if (p === space.size) {
      if (!trigger(space.toRow(row))) implies = false;
      return;
    }
    if (fixed[p] !== DONT_CARE) return visit(row, p + 1);
    for (let v = 0; v < space.sizes[p]!; v++) {
      row[p] = v;
      visit(row, p + 1);
    }
    row[p] = DONT_CARE;
  };
  visit([...fixed], 0);
  return implies;
}
