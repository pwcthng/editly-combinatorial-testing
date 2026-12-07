export interface Parameter {
  name: string;
  values: readonly string[];
  description?: string;
}

export type Row = Record<string, string>;

export interface Constraint {
  description: string;
  params: readonly string[];
  holds: (row: Row) => boolean;
}

export interface Model {
  name: string;
  parameters: readonly Parameter[];
  constraints: readonly Constraint[];
}

export const DONT_CARE = -1;

export type IndexRow = number[];

export function combinations<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  const result: T[][] = [];
  const pick = (start: number, acc: T[]) => {
    if (acc.length === k) {
      result.push([...acc]);
      return;
    }
    for (let i = start; i <= items.length - (k - acc.length); i++) {
      acc.push(items[i]!);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  pick(0, []);
  return result;
}

export function cartesian(sizes: readonly number[]): number[][] {
  return sizes.reduce<number[][]>(
    (acc, size) => acc.flatMap((prefix) => Array.from({ length: size }, (_, v) => [...prefix, v])),
    [[]],
  );
}

export class Space {
  readonly names: string[];
  readonly sizes: number[];
  private readonly constraints: { params: number[]; holds: (row: Row) => boolean }[];
  private readonly completableCache = new Map<string, boolean>();

  constructor(readonly model: Model) {
    this.names = model.parameters.map((p) => p.name);
    this.sizes = model.parameters.map((p) => p.values.length);
    if (new Set(this.names).size !== this.names.length)
      throw new Error(`${model.name}: duplicate parameter names`);
    this.constraints = model.constraints.map((c) => ({
      holds: c.holds,
      params: c.params.map((name) => {
        const index = this.names.indexOf(name);
        if (index < 0) throw new Error(`constraint "${c.description}": unknown parameter ${name}`);
        return index;
      }),
    }));
  }

  get size(): number {
    return this.names.length;
  }

  empty(): IndexRow {
    return this.names.map(() => DONT_CARE);
  }

  toRow(indices: IndexRow): Row {
    const row: Row = {};
    indices.forEach((v, p) => {
      if (v !== DONT_CARE) row[this.names[p]!] = this.model.parameters[p]!.values[v]!;
    });
    return row;
  }

  toIndices(row: Row): IndexRow {
    return this.model.parameters.map((p) => {
      const value = row[p.name];
      if (value === undefined) return DONT_CARE;
      const index = p.values.indexOf(value);
      if (index < 0) throw new Error(`${p.name}: unknown value "${value}"`);
      return index;
    });
  }

  consistent(indices: IndexRow): boolean {
    let row: Row | undefined;
    for (const c of this.constraints) {
      if (c.params.some((p) => indices[p] === DONT_CARE)) continue;
      row ??= this.toRow(indices);
      if (!c.holds(row)) return false;
    }
    return true;
  }

  completable(indices: IndexRow): boolean {
    const key = indices.join(",");
    const hit = this.completableCache.get(key);
    if (hit !== undefined) return hit;
    const result = this.complete(indices) !== undefined;
    this.completableCache.set(key, result);
    return result;
  }

  complete(indices: IndexRow): IndexRow | undefined {
    if (!this.consistent(indices)) return undefined;
    const p = indices.indexOf(DONT_CARE);
    if (p < 0) return [...indices];
    for (let v = 0; v < this.sizes[p]!; v++) {
      const next = [...indices];
      next[p] = v;
      const done = this.complete(next);
      if (done) return done;
    }
    return undefined;
  }

  countValid(): number {
    const count = (indices: IndexRow, p: number): number => {
      if (!this.consistent(indices)) return 0;
      if (p === this.size) return 1;
      let total = 0;
      for (let v = 0; v < this.sizes[p]!; v++) {
        indices[p] = v;
        total += count(indices, p + 1);
      }
      indices[p] = DONT_CARE;
      return total;
    };
    return count(this.empty(), 0);
  }

  totalCombinations(): number {
    return this.sizes.reduce((a, b) => a * b, 1);
  }
}

export function tupleKey(params: readonly number[], values: readonly number[]): string {
  return params.map((p, i) => `${p}=${values[i]}`).join(",");
}

export function parseTupleKey(key: string): [number, number][] {
  return key.split(",").map((part) => part.split("=").map(Number) as [number, number]);
}

export function validTuples(space: Space, t: number): string[] {
  const params = Array.from({ length: space.size }, (_, i) => i);
  const keys: string[] = [];
  for (const combo of combinations(params, t)) {
    for (const values of cartesian(combo.map((p) => space.sizes[p]!))) {
      const indices = space.empty();
      combo.forEach((p, i) => (indices[p] = values[i]!));
      if (space.completable(indices)) keys.push(tupleKey(combo, values));
    }
  }
  return keys;
}
