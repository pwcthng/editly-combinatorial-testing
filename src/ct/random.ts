import { DONT_CARE, type IndexRow, type Space } from "./model.js";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomRow(space: Space, rand: () => number): IndexRow {
  const row = space.empty();
  for (let p = 0; p < space.size; p++) {
    const candidates = Array.from({ length: space.sizes[p]! }, (_, v) => v).filter((v) => {
      row[p] = v;
      return space.completable(row);
    });
    row[p] = candidates[Math.floor(rand() * candidates.length)] ?? DONT_CARE;
  }
  return row;
}

export function randomSuite(space: Space, size: number, seed: number): IndexRow[] {
  const rand = mulberry32(seed);
  return Array.from({ length: size }, () => randomRow(space, rand));
}
