import { describe, expect, it } from "vitest";
import { parseVitestReport, refMatchesBranch } from "../../src/editly/runner.js";

describe("suite helpers", () => {
  it("matches editly refs to submodule branches", () => {
    expect(refMatchesBranch("main", "master")).toBe(true);
    expect(refMatchesBranch("main", "main")).toBe(true);
    expect(refMatchesBranch("mut-01", "mut-01-duration")).toBe(true);
    expect(refMatchesBranch("mut-01-duration", "mut-01-duration")).toBe(true);
    expect(refMatchesBranch("mut-01", "mut-02-fps")).toBe(false);
    expect(refMatchesBranch("main", "mut-01-duration")).toBe(false);
  });

  it("classifies vitest results into passed, failed, error and not executable", () => {
    const entries = parseVitestReport([
      {
        name: "/repo/tests/editly/CT-001.test.ts",
        status: "passed",
        assertionResults: [{ title: "CT-001 ok", status: "passed" }],
      },
      {
        name: "/repo/tests/editly/CT-002.test.ts",
        status: "failed",
        assertionResults: [
          {
            title: "CT-002 x",
            status: "failed",
            failureMessages: ["QcAssertionError: 1 assertion(s) failed"],
          },
        ],
      },
      {
        name: "/repo/tests/editly/CT-003.test.ts",
        status: "failed",
        assertionResults: [
          {
            title: "CT-003 x",
            status: "failed",
            failureMessages: ["TypeError: run.foo is not a function"],
          },
        ],
      },
      {
        name: "/repo/tests/editly/CT-004.test.ts",
        status: "failed",
        message: "SyntaxError: Unexpected token",
        assertionResults: [],
      },
      {
        name: "/repo/tests/editly/ct.test.ts",
        status: "passed",
        assertionResults: [{ title: "CT-005 a", fullName: "t2 CT-005 a", status: "skipped" }],
      },
    ]);
    expect(entries.map((e) => [e.test_id, e.status, e.executable])).toEqual([
      ["CT-001", "passed", true],
      ["CT-002", "failed", true],
      ["CT-003", "error", false],
      ["CT-004", "error", false],
      ["CT-005", "skipped", false],
    ]);
  });
});
