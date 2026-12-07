import { combinations, tupleKey, validTuples, type IndexRow, type Space } from "./model.js";

export interface Coverage {
  t: number;
  total: number;
  covered: number;
  ratio: number;
}

function rowTuples(row: IndexRow, t: number): string[] {
  const params = Array.from({ length: row.length }, (_, i) => i);
  return combinations(params, t).map((combo) =>
    tupleKey(
      combo,
      combo.map((p) => row[p]!),
    ),
  );
}

export function coverageCurve(space: Space, rows: IndexRow[], t: number): Coverage[] {
  const valid = new Set(validTuples(space, t));
  const covered = new Set<string>();
  return rows.map((row) => {
    for (const key of rowTuples(row, t)) if (valid.has(key)) covered.add(key);
    return { t, total: valid.size, covered: covered.size, ratio: covered.size / valid.size };
  });
}

export function coverage(space: Space, rows: IndexRow[], t: number): Coverage {
  const curve = coverageCurve(space, rows, t);
  return curve.at(-1) ?? { t, total: validTuples(space, t).length, covered: 0, ratio: 0 };
}

export function missingTuples(space: Space, rows: IndexRow[], t: number): string[] {
  const covered = new Set(rows.flatMap((row) => rowTuples(row, t)));
  return validTuples(space, t).filter((key) => !covered.has(key));
}
