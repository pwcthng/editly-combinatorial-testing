import {
  cartesian,
  combinations,
  DONT_CARE,
  parseTupleKey,
  tupleKey,
  type IndexRow,
  type Space,
} from "./model.js";

function placeTuple(test: IndexRow, params: readonly number[], values: readonly number[]): boolean {
  return params.every((p, i) => test[p] === DONT_CARE || test[p] === values[i]);
}

function valueOrder(size: number, rand?: () => number): number[] {
  const values = Array.from({ length: size }, (_, v) => v);
  if (!rand) return values;
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [values[i], values[j]] = [values[j]!, values[i]!];
  }
  return values;
}

export function ipog(space: Space, t: number, rand?: () => number): IndexRow[] {
  const n = space.size;
  const strength = Math.min(Math.max(t, 1), n);
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => space.sizes[b]! - space.sizes[a]! || a - b,
  );

  const first = order.slice(0, strength);
  const tests: IndexRow[] = cartesian(first.map((p) => space.sizes[p]!))
    .map((values) => {
      const test = space.empty();
      first.forEach((p, i) => (test[p] = values[i]!));
      return test;
    })
    .filter((test) => space.completable(test));

  for (let k = strength; k < n; k++) {
    const p = order[k]!;
    const prevCombos = combinations(order.slice(0, k), strength - 1).map((c) =>
      [...c, p].sort((a, b) => a - b),
    );

    const uncovered = new Set<string>();
    for (const combo of prevCombos) {
      for (const values of cartesian(combo.map((q) => space.sizes[q]!))) {
        const tuple = space.empty();
        combo.forEach((q, i) => (tuple[q] = values[i]!));
        if (space.completable(tuple)) uncovered.add(tupleKey(combo, values));
      }
    }

    const coveredBy = (test: IndexRow): string[] =>
      prevCombos
        .filter((combo) => combo.every((q) => test[q] !== DONT_CARE))
        .map((combo) =>
          tupleKey(
            combo,
            combo.map((q) => test[q]!),
          ),
        )
        .filter((key) => uncovered.has(key));

    for (const test of tests) {
      let best = { value: DONT_CARE, keys: [] as string[] };
      for (const v of valueOrder(space.sizes[p]!, rand)) {
        test[p] = v;
        if (!space.completable(test)) continue;
        const keys = coveredBy(test);
        if (best.value === DONT_CARE || keys.length > best.keys.length) best = { value: v, keys };
      }
      test[p] = best.value;
      for (const key of best.keys) uncovered.delete(key);
    }

    for (const key of uncovered) {
      const pairs = parseTupleKey(key);
      const params = pairs.map(([q]) => q);
      const values = pairs.map(([, v]) => v);
      const target = tests.find((test) => {
        if (!placeTuple(test, params, values)) return false;
        const merged = [...test];
        params.forEach((q, i) => (merged[q] = values[i]!));
        return space.completable(merged);
      });
      if (target) {
        params.forEach((q, i) => (target[q] = values[i]!));
      } else {
        const test = space.empty();
        params.forEach((q, i) => (test[q] = values[i]!));
        tests.push(test);
      }
    }
  }

  return tests.map((test) => {
    const full = space.complete(test);
    if (!full)
      throw new Error(`ipog produced an invalid test: ${JSON.stringify(space.toRow(test))}`);
    return full;
  });
}
