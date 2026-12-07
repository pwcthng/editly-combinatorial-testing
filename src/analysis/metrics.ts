import { join } from "node:path";
import { config } from "../config.js";
import type { Row } from "../ct/model.js";
import { loadSuite } from "../ct/suite.js";
import { TRIGGERS } from "../ct/triggers.js";
import { ctTestId } from "../editly/mapper.js";
import { loadExecSummary } from "../editly/runner.js";
import {
  Mutants,
  RunResult,
  type ExecSummary,
  type Mutant,
  type SuiteMetrics,
} from "../schemas.js";
import { listDirs, listFiles, ratio, readJson, readJsonIfExists } from "../util.js";

export async function loadMutants(): Promise<Mutant[]> {
  return (await readJsonIfExists(join(config.mutantsDir, "mutants.json"), Mutants)) ?? [];
}

export async function loadExecs(): Promise<{ name: string; dir: string; summary: ExecSummary }[]> {
  const root = join(config.runsDir, "exec");
  const result = [];
  for (const name of await listDirs(root)) {
    const dir = join(root, name);
    const summary = await loadExecSummary(dir);
    if (summary) result.push({ name, dir, summary });
  }
  return result;
}

const isFailure = (status: string) => status === "failed" || status === "error";

export async function suiteRowsById(suite: string): Promise<Map<string, Row>> {
  const { rows } = await loadSuite(suite);
  return new Map(rows.map((row, i) => [ctTestId(i), row]));
}

export function realBugFailures(main: ExecSummary, rows: Map<string, Row>, bug: Mutant): string[] {
  const trigger = TRIGGERS[bug.id];
  if (!trigger) return [];
  return main.tests
    .filter((t) => isFailure(t.status) && rows.has(t.test_id) && trigger(rows.get(t.test_id)!))
    .map((t) => t.test_id);
}

export function falsePositiveRate(
  main: ExecSummary | undefined,
  explained: Set<string> = new Set(),
): number | null {
  if (!main) return null;
  const executed = main.tests.filter((t) => t.executable);
  const unexplained = executed.filter((t) => t.status === "failed" && !explained.has(t.test_id));
  return ratio(unexplained.length, executed.length);
}

export function isKilled(main: ExecSummary, mutant: ExecSummary): boolean {
  return newFailures(main, mutant).length > 0;
}

export function mutantFor(mutants: Mutant[], summary: ExecSummary): Mutant | undefined {
  return mutants.find(
    (m) =>
      m.kind === "mutant" &&
      (summary.editly_ref === m.editly_ref || m.editly_ref.startsWith(`${summary.editly_ref}-`)),
  );
}

export async function computeMetrics(): Promise<SuiteMetrics[]> {
  const [mutants, execs] = await Promise.all([loadMutants(), loadExecs()]);
  const suites = [...new Set(execs.map((e) => e.summary.suite))].sort();

  const rows: SuiteMetrics[] = [];
  for (const suite of suites) {
    const own = execs.filter((e) => e.summary.suite === suite);
    const main = own.find((e) => e.summary.editly_ref === "main")?.summary;
    const mutantRuns = own
      .map((e) => ({ summary: e.summary, mutant: mutantFor(mutants, e.summary) }))
      .filter((e): e is { summary: ExecSummary; mutant: Mutant } => !!e.mutant);
    const killed = main
      ? mutantRuns.filter((e) => isKilled(main, e.summary)).map((e) => e.mutant.id)
      : [];
    const rowsById = await suiteRowsById(suite);
    const realBugs = mutants.filter((m) => m.kind === "real");
    const explained = new Set(
      main ? realBugs.flatMap((bug) => realBugFailures(main, rowsById, bug)) : [],
    );
    const found = main
      ? realBugs.filter((bug) => realBugFailures(main, rowsById, bug).length).map((b) => b.id)
      : [];

    let renderMs = 0;
    for (const e of own) {
      for (const f of await listFiles(join(e.dir, "runs"), /\.json$/)) {
        const run = await readJson(join(e.dir, "runs", f), RunResult);
        if (!run.cached) renderMs += run.duration_ms;
      }
    }

    rows.push({
      suite,
      tests: main?.tests.length ?? 0,
      executable: main?.tests.filter((t) => t.executable).length ?? 0,
      false_positive_rate: falsePositiveRate(main, explained),
      mutants_run: mutantRuns.length,
      mutants_killed: killed.length,
      mutation_score: main ? ratio(killed.length, mutantRuns.length) : null,
      killed: killed.sort().join(" "),
      real_bugs_found: found.join(" "),
      render_ms: renderMs,
    });
  }
  return rows;
}

export interface KillCell {
  killed: boolean;
  failing: number;
}

export interface KillMatrix {
  suites: string[];
  mutants: Mutant[];
  cells: Record<string, Record<string, KillCell>>;
}

export function newFailures(main: ExecSummary, mutant: ExecSummary): string[] {
  const passedOnMain = new Set(
    main.tests.filter((t) => t.status === "passed").map((t) => t.test_id),
  );
  return mutant.tests
    .filter((t) => passedOnMain.has(t.test_id) && isFailure(t.status))
    .map((t) => t.test_id);
}

export async function killMatrix(): Promise<KillMatrix> {
  const [mutants, execs] = await Promise.all([loadMutants(), loadExecs()]);
  const suites = [...new Set(execs.map((e) => e.summary.suite))].sort();
  const cells: KillMatrix["cells"] = {};
  for (const suite of suites) {
    cells[suite] = {};
    const own = execs.filter((e) => e.summary.suite === suite).map((e) => e.summary);
    const main = own.find((s) => s.editly_ref === "main");
    if (!main) continue;
    for (const summary of own) {
      const mutant = mutantFor(mutants, summary);
      if (!mutant) continue;
      const failing = newFailures(main, summary).length;
      cells[suite]![mutant.id] = { killed: failing > 0, failing };
    }
    const rowsById = await suiteRowsById(suite);
    for (const bug of mutants.filter((m) => m.kind === "real")) {
      const failing = realBugFailures(main, rowsById, bug).length;
      cells[suite]![bug.id] = { killed: failing > 0, failing };
    }
  }
  return { suites, mutants, cells };
}
