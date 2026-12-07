import { describe, expect, it } from "vitest";
import { coverage, missingTuples } from "../../src/ct/coverage.js";
import { editlyModel } from "../../src/ct/editly-model.js";
import { ipog } from "../../src/ct/ipog.js";
import { combinations, Space, validTuples, type Model } from "../../src/ct/model.js";
import { randomSuite } from "../../src/ct/random.js";

const toy: Model = {
  name: "toy",
  parameters: [
    { name: "a", values: ["0", "1", "2"] },
    { name: "b", values: ["0", "1", "2"] },
    { name: "c", values: ["0", "1"] },
    { name: "d", values: ["0", "1"] },
    { name: "e", values: ["0", "1"] },
  ],
  constraints: [
    {
      description: "a=2 forbids b=2",
      params: ["a", "b"],
      holds: (r) => !(r.a === "2" && r.b === "2"),
    },
    {
      description: "c=1 implies d=1",
      params: ["c", "d"],
      holds: (r) => r.c !== "1" || r.d === "1",
    },
  ],
};

describe("Space", () => {
  const space = new Space(toy);

  it("counts valid combinations under constraints", () => {
    expect(space.totalCombinations()).toBe(72);
    expect(space.countValid()).toBe(8 * 3 * 2);
  });

  it("rejects tuples that cannot be completed", () => {
    expect(space.completable(space.toIndices({ a: "2", b: "2" }))).toBe(false);
    expect(space.completable(space.toIndices({ c: "1", d: "0" }))).toBe(false);
    expect(space.completable(space.toIndices({ a: "2", b: "1", c: "1" }))).toBe(true);
  });

  it("excludes invalid tuples from the coverage target", () => {
    expect(validTuples(space, 1)).toHaveLength(12);
    expect(validTuples(space, 2)).not.toContain("0=2,1=2");
  });

  it("enumerates combinations", () => {
    expect(combinations([1, 2, 3, 4], 2)).toHaveLength(6);
    expect(combinations([1, 2], 0)).toEqual([[]]);
  });
});

describe("ipog", () => {
  it.each([1, 2, 3])("covers every valid %i-way tuple of the toy model", (t) => {
    const space = new Space(toy);
    const rows = ipog(space, t);
    expect(coverage(space, rows, t).ratio).toBe(1);
    expect(rows.every((r) => space.consistent(r) && !r.includes(-1))).toBe(true);
  });

  it("produces far fewer pairwise tests than the valid space", () => {
    const space = new Space(toy);
    expect(ipog(space, 2).length).toBeLessThan(15);
  });

  it("is deterministic", () => {
    const space = new Space(toy);
    expect(ipog(space, 2)).toEqual(ipog(space, 2));
  });

  it("covers every valid pair of the Editly model with valid rows", () => {
    const space = new Space(editlyModel);
    const rows = ipog(space, 2);
    expect(coverage(space, rows, 2).ratio).toBe(1);
    expect(missingTuples(space, rows, 2)).toEqual([]);
    expect(rows.every((r) => space.consistent(r))).toBe(true);
    expect(rows.length).toBeLessThan(40);
  });
});

describe("random", () => {
  it("is reproducible from the seed and respects constraints", () => {
    const space = new Space(editlyModel);
    const a = randomSuite(space, 20, 7);
    expect(a).toEqual(randomSuite(space, 20, 7));
    expect(a).not.toEqual(randomSuite(space, 20, 8));
    expect(a.every((r) => space.consistent(r) && !r.includes(-1))).toBe(true);
  });

  it("covers fewer pairs than ipog with the same number of rows", () => {
    const space = new Space(editlyModel);
    const pairwise = ipog(space, 2);
    const random = randomSuite(space, pairwise.length, 1);
    expect(coverage(space, random, 2).ratio).toBeLessThan(1);
  });
});
