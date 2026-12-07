import { config as loadEnv } from "dotenv";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

loadEnv({ quiet: true });

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const env = (key: string, fallback: string): string => process.env[key] || fallback;
const num = (key: string, fallback: number): number => {
  const value = Number(process.env[key]);
  return Number.isFinite(value) && process.env[key] !== "" ? value : fallback;
};
const fromRoot = (p: string): string => (isAbsolute(p) ? p : join(ROOT, p));
export const config = {
  root: ROOT,
  runsDir: fromRoot(env("RUNS_DIR", "runs")),
  fixturesDir: fromRoot(env("FIXTURES_DIR", "fixtures")),
  mutantsDir: join(ROOT, "mutants"),
  testsDir: join(ROOT, "tests"),
  editlyDir: fromRoot(env("EDITLY_DIR", "editly")),
  editlyCli: fromRoot(env("EDITLY_CLI", "editly/dist/cli.js")),
  editlyTimeoutMs: num("EDITLY_TIMEOUT_MS", 120_000),
};

export interface ExecContext {
  suite: string;
  editlyRef: string;
}

export function execContext(): ExecContext {
  return {
    suite: env("QC_SUITE", "adhoc"),
    editlyRef: env("QC_EDITLY_REF", "main"),
  };
}

export const paths = {
  ct: () => join(config.runsDir, "ct"),
  report: () => join(config.runsDir, "report"),
  cache: () => join(config.runsDir, ".cache"),
  execName: (ctx: ExecContext) => [ctx.suite, ctx.editlyRef].join("-").replace(/[^\w.-]/g, "_"),
  exec: (ctx: ExecContext = execContext()) => join(config.runsDir, "exec", paths.execName(ctx)),
};
