import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import JSON5 from "json5";
import { config, execContext, paths, type ExecContext } from "../config.js";
import { RunResult } from "../schemas.js";
import { exec, readJsonIfExists, sha256, writeJson, writeText } from "../util.js";

export interface RunOptions {
  timeoutMs?: number;
  noCache?: boolean;
  ctx?: ExecContext;
}

let commitCache: string | undefined;

async function editlyCommit(): Promise<string> {
  if (commitCache) return commitCache;
  const res = await exec("git", ["-C", config.editlyDir, "rev-parse", "HEAD"]);
  commitCache = res.code === 0 ? res.stdout.trim() : "unknown";
  return commitCache;
}

export async function editlyBranch(): Promise<string> {
  const res = await exec("git", ["-C", config.editlyDir, "rev-parse", "--abbrev-ref", "HEAD"]);
  return res.code === 0 ? res.stdout.trim() : "unknown";
}

function editlyCommand(): { cmd: string; args: string[] } {
  const cli = config.editlyCli;
  return /\.(c|m)?js$/.test(cli) ? { cmd: process.execPath, args: [cli] } : { cmd: cli, args: [] };
}

export async function runSpec(
  testId: string,
  specPath: string,
  opts: RunOptions = {},
): Promise<RunResult> {
  const ctx = opts.ctx ?? execContext();
  const execDir = paths.exec(ctx);
  const absSpec = resolve(config.root, specPath);
  const original = JSON5.parse(await readFile(absSpec, "utf8")) as Record<string, unknown>;
  const ext = extname(String(original.outPath ?? "")) || ".mp4";
  const commit = await editlyCommit();
  const { outPath: _ignored, ...content } = original;
  const key = sha256(JSON.stringify({ content, commit, ext })).slice(0, 16);
  const cacheDir = join(paths.cache(), key);
  const outputPath = join(cacheDir, `out${ext}`);
  const resultFile = join(cacheDir, "result.json");

  let result: RunResult | undefined;
  if (!opts.noCache) {
    const cached = await readJsonIfExists(resultFile, RunResult);
    if (cached && (cached.exit_code !== 0 || existsSync(outputPath))) {
      result = {
        ...cached,
        test_id: testId,
        spec_path: specPath,
        editly_ref: ctx.editlyRef,
        cached: true,
      };
    }
  }

  if (!result) {
    const effectiveSpec = join(cacheDir, "spec.json5");
    await writeText(effectiveSpec, JSON5.stringify({ ...content, outPath: outputPath }, null, 2));
    const { cmd, args } = editlyCommand();
    const res = await exec(cmd, [...args, "--json", effectiveSpec], {
      cwd: config.root,
      timeoutMs: opts.timeoutMs ?? config.editlyTimeoutMs,
      env: process.env,
    });
    result = {
      test_id: testId,
      exit_code: res.timedOut ? -1 : res.code,
      stdout: res.stdout,
      stderr: res.stderr,
      duration_ms: res.durationMs,
      output_path: outputPath,
      timed_out: res.timedOut,
      spec_path: specPath,
      editly_ref: ctx.editlyRef,
      editly_commit: commit,
      cache_key: key,
      cached: false,
    };
    if (!res.timedOut) await writeJson(resultFile, result);
  }

  await writeText(
    join(execDir, "logs", `${testId}.log`),
    `# ${testId} exit=${result.exit_code} timed_out=${result.timed_out} cached=${result.cached} duration_ms=${result.duration_ms}\n# spec=${specPath}\n\n## stdout\n${result.stdout}\n\n## stderr\n${result.stderr}\n`,
  );
  await writeJson(join(execDir, "runs", `${testId}.json`), result);
  return result;
}
