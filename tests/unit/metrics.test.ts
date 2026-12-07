import { describe, expect, it } from "vitest";
import { falsePositiveRate, isKilled, mutantFor } from "../../src/analysis/metrics.js";
import { toCsv } from "../../src/util.js";
import type { ExecSummary, Mutant } from "../../src/schemas.js";
import { ratio } from "../../src/util.js";

const summary = (
  ref: string,
  statuses: Record<string, "passed" | "failed" | "error">,
): ExecSummary => ({
  suite: "t2",
  editly_ref: ref,
  started_at: "",
  finished_at: "",
  tests: Object.entries(statuses).map(([test_id, status]) => ({
    test_id,
    file: "f",
    title: test_id,
    status,
    executable: status !== "error",
    failure_messages: [],
  })),
});

describe("metrics", () => {
  it("computes false positive rate over executable tests", () => {
    expect(
      falsePositiveRate(summary("main", { a: "passed", b: "failed", c: "passed", d: "error" })),
    ).toBeCloseTo(1 / 3);
    expect(falsePositiveRate(undefined)).toBeNull();
    const main = summary("main", { a: "passed", b: "failed", c: "failed" });
    expect(falsePositiveRate(main, new Set(["b"]))).toBeCloseTo(1 / 3);
  });

  it("kills a mutant when a test that passed on main fails", () => {
    const main = summary("main", { a: "passed", b: "failed" });
    expect(isKilled(main, summary("mut-01", { a: "failed", b: "failed" }))).toBe(true);
    expect(isKilled(main, summary("mut-02", { a: "passed", b: "failed" }))).toBe(false);
  });

  it("maps exec summaries to mutants", () => {
    const mutants: Mutant[] = [
      {
        id: "mut-06",
        kind: "mutant",
        editly_ref: "mut-06-clip-order",
        description: "",
        location: "",
        trigger: "",
      },
    ];
    expect(mutantFor(mutants, summary("mut-06", {}))?.id).toBe("mut-06");
    expect(mutantFor(mutants, summary("mut-06-clip-order", {}))?.id).toBe("mut-06");
    expect(mutantFor(mutants, summary("main", {}))).toBeUndefined();
  });

  it("has safe numeric helpers", () => {
    expect(ratio(1, 0)).toBeNull();
  });
});

describe("csv", () => {
  it("quotes fields with commas, quotes and newlines", () => {
    const rows = [
      { a: "x,y", b: 'say "hi"', c: 1.23456, d: null },
      { a: "line\nbreak", b: "", c: 2, d: "z" },
    ];
    expect(toCsv(rows)).toBe('a,b,c,d\n"x,y","say ""hi""",1.2346,\n"line\nbreak",,2,z\n');
  });
});
