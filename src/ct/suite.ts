import { join } from "node:path";
import { z } from "zod";
import { paths } from "../config.js";
import { listFiles, readJson, writeJson } from "../util.js";
import { coverage } from "./coverage.js";
import { ipog } from "./ipog.js";
import type { IndexRow, Space } from "./model.js";
import { mulberry32, randomSuite } from "./random.js";

export const CtSuite = z.object({
  name: z.string(),
  model: z.string(),
  strategy: z.enum(["ipog", "random"]),
  t: z.number().int().optional(),
  seed: z.number().int().optional(),
  generated_at: z.string(),
  generation_ms: z.number(),
  parameters: z.array(z.string()),
  rows: z.array(z.record(z.string(), z.string())),
});
export type CtSuite = z.infer<typeof CtSuite>;

export type GenerateOptions =
  | { strategy: "ipog"; t: number; seed?: number }
  | { strategy: "random"; size: number; seed: number };

export function suiteName(opts: GenerateOptions): string {
  if (opts.strategy === "random") return `random-n${opts.size}-s${opts.seed}`;
  return opts.seed === undefined ? `t${opts.t}` : `t${opts.t}-s${opts.seed}`;
}

export function generateSuite(space: Space, opts: GenerateOptions): CtSuite {
  const started = performance.now();
  const rows =
    opts.strategy === "ipog"
      ? ipog(space, opts.t, opts.seed === undefined ? undefined : mulberry32(opts.seed))
      : randomSuite(space, opts.size, opts.seed);
  return {
    name: suiteName(opts),
    model: space.model.name,
    strategy: opts.strategy,
    ...(opts.strategy === "ipog" ? { t: opts.t } : {}),
    ...(opts.seed === undefined ? {} : { seed: opts.seed }),
    generated_at: new Date().toISOString(),
    generation_ms: Math.round(performance.now() - started),
    parameters: space.names,
    rows: rows.map((r) => space.toRow(r)),
  };
}

export function suiteRows(space: Space, suite: CtSuite): IndexRow[] {
  return suite.rows.map((r) => space.toIndices(r));
}

export function coverageSummary(space: Space, rows: IndexRow[], strengths = [1, 2, 3]) {
  return Object.fromEntries(strengths.map((t) => [`t${t}`, coverage(space, rows, t)]));
}

export const suiteFile = (name: string): string => join(paths.ct(), `${name}.json`);

export async function saveSuite(suite: CtSuite): Promise<string> {
  const file = suiteFile(suite.name);
  await writeJson(file, suite);
  return file;
}

export async function loadSuite(name: string): Promise<CtSuite> {
  return readJson(suiteFile(name), CtSuite);
}

export async function loadSuites(): Promise<CtSuite[]> {
  const files = await listFiles(paths.ct(), /\.json$/);
  return Promise.all(files.map((f) => readJson(join(paths.ct(), f), CtSuite)));
}
