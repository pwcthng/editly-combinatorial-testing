import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { config, paths, type ExecContext } from "../config.js";
import { ExecSummary, type ExecTestEntry } from "../schemas.js";
import { exec, readJsonIfExists, writeJson } from "../util.js";
import { editlyBranch } from "./run.js";

interface VitestAssertion {
  title: string;
  fullName?: string;
  status: string;
  failureMessages?: string[];
}

interface VitestFile {
  name: string;
  status: string;
  message?: string;
  assertionResults: VitestAssertion[];
}

const TEST_ID = /CT-\d{3}/;

export function refMatchesBranch(ref: string, branch: string): boolean {
  if (ref === "main") return branch === "main" || branch === "master";
  return branch === ref || branch.startsWith(`${ref}-`);
}

export function parseVitestReport(files: VitestFile[]): ExecTestEntry[] {
  const entries: ExecTestEntry[] = [];
  for (const file of files) {
    const rel = relative(config.root, file.name);
    const fileId = basename(file.name).match(TEST_ID)?.[0];
    if (!file.assertionResults.length) {
      entries.push({
        test_id: fileId ?? basename(file.name),
        file: rel,
        title: basename(file.name),
        status: file.status === "passed" ? "passed" : "error",
        executable: file.status === "passed",
        failure_messages: file.message ? [file.message] : [],
      });
      continue;
    }
    for (const a of file.assertionResults) {
      const messages = a.failureMessages ?? [];
      const testId = (a.fullName ?? a.title).match(TEST_ID)?.[0] ?? fileId ?? a.title;
      let status: ExecTestEntry["status"];
      if (a.status === "passed") status = "passed";
      else if (a.status === "failed")
        status =
          messages.length && messages.every((m) => m.includes("QcAssertionError"))
            ? "failed"
            : "error";
      else status = "skipped";
      entries.push({
        test_id: testId,
        file: rel,
        title: a.fullName ?? a.title,
        status,
        executable: status === "passed" || status === "failed",
        failure_messages: messages,
      });
    }
  }
  return entries;
}

interface RunSuiteOptions {
  suite: string;
  editlyRef: string;
  allowRefMismatch?: boolean;
}

export async function runSuite(
  opts: RunSuiteOptions,
): Promise<{ summary: ExecSummary; execDir: string; exitCode: number }> {
  const branch = await editlyBranch();
  if (!opts.allowRefMismatch && !refMatchesBranch(opts.editlyRef, branch)) {
    throw new Error(
      `Editly submodule is on "${branch}" but --editly-ref is "${opts.editlyRef}". Run: bash mutants/switch.sh ${opts.editlyRef}`,
    );
  }

  const ctx: ExecContext = {
    suite: opts.suite,
    editlyRef: opts.editlyRef,
  };
  const execDir = paths.exec(ctx);
  for (const sub of ["assertions", "runs", "logs"])
    await rm(join(execDir, sub), { recursive: true, force: true });

  const target = join(config.testsDir, "editly");
  if (!existsSync(target)) throw new Error(`No tests at ${relative(config.root, target)}`);

  const reportFile = join(execDir, "vitest.json");
  const startedAt = new Date().toISOString();
  const vitest = join(config.root, "node_modules", "vitest", "vitest.mjs");
  const res = await exec(
    process.execPath,
    [
      vitest,
      "run",
      relative(config.root, target),
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${reportFile}`,
    ],
    {
      cwd: config.root,
      stdio: "inherit",
      env: {
        ...process.env,
        QC_SUITE: opts.suite,
        QC_EDITLY_REF: opts.editlyRef,
        QC_CT_SUITE: opts.suite,
      },
    },
  );

  if (!existsSync(reportFile)) throw new Error(`Vitest produced no report (exit ${res.code})`);
  const report = JSON.parse(await readFile(reportFile, "utf8")) as { testResults: VitestFile[] };
  const summary: ExecSummary = {
    suite: opts.suite,
    editly_ref: opts.editlyRef,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    tests: parseVitestReport(report.testResults),
  };
  await writeJson(join(execDir, "summary.json"), summary);

  return { summary, execDir, exitCode: res.code };
}

export async function loadExecSummary(execDir: string): Promise<ExecSummary | undefined> {
  return readJsonIfExists(join(execDir, "summary.json"), ExecSummary);
}
