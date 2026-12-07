import { coverage } from "./coverage.js";
import { ipog } from "./ipog.js";
import type { IndexRow, Space } from "./model.js";
import { mulberry32, randomSuite } from "./random.js";
import { TRIGGERS } from "./triggers.js";

export interface StudyRow {
  strategy: string;
  suites: number;
  rows: string;
  t2: number;
  t3: number;
  hits: Record<string, number>;
}

function summarize(space: Space, strategy: string, suites: IndexRow[][]): StudyRow {
  const sizes = suites.map((s) => s.length);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  return {
    strategy,
    suites: suites.length,
    rows:
      Math.min(...sizes) === Math.max(...sizes)
        ? String(sizes[0])
        : `${Math.min(...sizes)}-${Math.max(...sizes)}`,
    t2: mean(suites.map((s) => coverage(space, s, 2).ratio)),
    t3: mean(suites.map((s) => coverage(space, s, 3).ratio)),
    hits: Object.fromEntries(
      Object.entries(TRIGGERS).map(([id, trigger]) => [
        id,
        suites.filter((s) => s.some((r) => trigger(space.toRow(r)))).length / suites.length,
      ]),
    ),
  };
}

export function seedStudy(space: Space, seeds: number): StudyRow[] {
  const list = Array.from({ length: seeds }, (_, i) => i + 1);
  const pairwise = list.map((s) => ipog(space, 2, mulberry32(s)));
  const size = Math.round(pairwise.reduce((a, s) => a + s.length, 0) / pairwise.length);
  return [
    summarize(space, "ipog t1", [ipog(space, 1)]),
    summarize(space, "ipog t2 (seeded)", pairwise),
    summarize(
      space,
      `random n=${size}`,
      list.map((s) => randomSuite(space, size, s)),
    ),
    summarize(
      space,
      "ipog t3 (seeded)",
      list.map((s) => ipog(space, 3, mulberry32(s))),
    ),
  ];
}
