#!/usr/bin/env node
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { Command, Option } from "commander";
import { config, paths } from "./config.js";
import { localizeAll } from "./analysis/fault-localization.js";
import { editlyModel } from "./ct/editly-model.js";
import { buildCase, fixtureIndex } from "./editly/mapper.js";
import { Space, validTuples } from "./ct/model.js";
import {
  coverageSummary,
  generateSuite,
  loadSuite,
  loadSuites,
  saveSuite,
  suiteFile,
  suiteRows,
  type GenerateOptions,
} from "./ct/suite.js";
import { triggerHits } from "./ct/triggers.js";
import { seedStudy } from "./ct/study.js";
import { loadManifest } from "./editly/fixtures.js";
import { computeMetrics, loadMutants } from "./analysis/metrics.js";
import { buildReport } from "./analysis/report.js";
import { writeCsv } from "./util.js";
import { renderHtml } from "./analysis/html.js";
import { runSuite } from "./editly/runner.js";
import { buildSpec, serializeSpec } from "./editly/spec.js";
import { writeText } from "./util.js";

const program = new Command()
  .name("editly-ct")
  .description("Combinatorial testing of Editly")
  .showHelpAfterError();

const rel = (p: string) => relative(config.root, p);
const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
const label = (row: Record<string, string>) =>
  Object.entries(row)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");

program
  .command("model")
  .description("Show the input parameter model, its constraints and the size of the input space")
  .action(() => {
    const space = new Space(editlyModel);
    console.table(
      editlyModel.parameters.map((p) => ({
        parameter: p.name,
        values: p.values.join(" | "),
        n: p.values.length,
        description: p.description ?? "",
      })),
    );
    console.log("constraints:");
    for (const c of editlyModel.constraints)
      console.log(`  - ${c.description} [${c.params.join(", ")}]`);
    console.log(`\nall combinations:   ${space.totalCombinations().toLocaleString("en-US")}`);
    console.log(`valid combinations: ${space.countValid().toLocaleString("en-US")}`);
    for (const t of [1, 2, 3])
      console.log(`valid ${t}-way tuples: ${validTuples(space, t).length.toLocaleString("en-US")}`);
  });

program
  .command("generate")
  .description("Generate a combinatorial test suite (IPOG t-way or seeded random)")
  .addOption(
    new Option("--strategy <strategy>", "generation strategy")
      .choices(["ipog", "random"])
      .default("ipog"),
  )
  .option("--t <n>", "interaction strength for ipog", Number, 2)
  .option("--size <n>", "number of rows for random (default: size of suite t2)", Number)
  .option("--seed <n>", "random: sampling seed (default 1); ipog: randomized tie-breaking", Number)
  .option("--quiet", "do not print the rows")
  .action(
    async (opts: {
      strategy: "ipog" | "random";
      t: number;
      size?: number;
      seed?: number;
      quiet?: boolean;
    }) => {
      const space = new Space(editlyModel);
      let gen: GenerateOptions;
      if (opts.strategy === "ipog") gen = { strategy: "ipog", t: opts.t, seed: opts.seed };
      else {
        let size = opts.size;
        if (size === undefined) {
          if (!existsSync(suiteFile("t2")))
            throw new Error("--size is required when there is no t2 suite");
          size = (await loadSuite("t2")).rows.length;
        }
        gen = { strategy: "random", size, seed: opts.seed ?? 1 };
      }
      const suite = generateSuite(space, gen);
      const file = await saveSuite(suite);
      if (!opts.quiet) console.table(suite.rows);
      const cov = coverageSummary(space, suiteRows(space, suite));
      console.log(
        `${suite.name}: ${suite.rows.length} rows in ${suite.generation_ms} ms | ` +
          Object.entries(cov)
            .map(([t, c]) => `${t} ${pct(c.ratio)} (${c.covered}/${c.total})`)
            .join(" | "),
      );
      console.log(`wrote ${rel(file)}`);
    },
  );

program
  .command("coverage")
  .description("Compare t-way coverage of every generated suite")
  .option("--t <n...>", "strengths to measure", (v, acc: number[]) => [...acc, Number(v)], [])
  .action(async (opts: { t: number[] }) => {
    const space = new Space(editlyModel);
    const strengths = opts.t.length ? opts.t : [1, 2, 3];
    const suites = await loadSuites();
    if (!suites.length) throw new Error("no suites in runs/ct; run generate first");
    console.table(
      suites.map((s) => ({
        suite: s.name,
        rows: s.rows.length,
        ...Object.fromEntries(
          Object.entries(coverageSummary(space, suiteRows(space, s), strengths)).map(([t, c]) => [
            `${t} coverage`,
            pct(c.ratio),
          ]),
        ),
      })),
    );
  });

program
  .command("show")
  .description("Show the test case and Editly spec derived from one row of a suite")
  .requiredOption("--suite <name>", "suite name, e.g. t2")
  .requiredOption("--row <n>", "1-based row number (CT-<n>)", Number)
  .action(async (opts: { suite: string; row: number }) => {
    const suite = await loadSuite(opts.suite);
    const row = suite.rows[opts.row - 1];
    if (!row) throw new Error(`${opts.suite} has ${suite.rows.length} rows`);
    const tc = buildCase(row, opts.row - 1, fixtureIndex(await loadManifest()));
    console.log(`# ${tc.test_id}: ${label(row)}\n`);
    console.log("## expected (oracle)");
    console.log(JSON.stringify(tc.expected, null, 2));
    console.log("\n## Editly spec");
    console.log(serializeSpec(buildSpec(tc, `out/${tc.test_id}.${tc.input.outFormat}`)));
  });

program
  .command("triggers")
  .description("Count the rows of each suite that hit the interaction triggering each mutant")
  .action(async () => {
    const [suites, mutants] = await Promise.all([loadSuites(), loadMutants()]);
    console.table(
      mutants.map((m) => ({
        mutant: m.id,
        trigger: m.trigger,
        ...Object.fromEntries(suites.map((s) => [s.name, triggerHits(m.id, s.rows)])),
      })),
    );
  });

program
  .command("study")
  .description("Repeat generation with many seeds and measure how often each mutant trigger is hit")
  .option("--seeds <n>", "number of seeds per strategy", Number, 20)
  .action((opts: { seeds: number }) => {
    const rows = seedStudy(new Space(editlyModel), opts.seeds);
    console.table(
      rows.map((r) => ({
        strategy: r.strategy,
        suites: r.suites,
        rows: r.rows,
        "t2 coverage": pct(r.t2),
        "t3 coverage": pct(r.t3),
        ...Object.fromEntries(Object.entries(r.hits).map(([id, h]) => [id, pct(h)])),
      })),
    );
    console.log("mut-NN columns: share of suites with at least one row hitting the mutant trigger");
  });

program
  .command("test")
  .description("Run a test suite against the current Editly submodule checkout")
  .requiredOption("--suite <name>", "generated suite, e.g. t2")
  .option("--editly-ref <ref>", "Editly ref label: main or a mutation branch (mut-01...)", "main")
  .option("--allow-ref-mismatch", "do not check the submodule branch")
  .action(async (opts: { suite: string; editlyRef: string; allowRefMismatch?: boolean }) => {
    if (!existsSync(suiteFile(opts.suite)))
      throw new Error(`no suite ${rel(suiteFile(opts.suite))}; run generate`);
    const { summary, execDir } = await runSuite({
      suite: opts.suite,
      editlyRef: opts.editlyRef,
      allowRefMismatch: opts.allowRefMismatch,
    });
    const count = (s: string) => summary.tests.filter((t) => t.status === s).length;
    console.log(
      `\n${rel(execDir)}: ${count("passed")} passed, ${count("failed")} failed, ${count("error")} error, ${count("skipped")} skipped`,
    );
  });

program
  .command("localize")
  .description("Find the smallest parameter combinations that explain the failures on a mutant")
  .option("--suite <name>", "only this suite, e.g. t2")
  .option("--ref <mutant>", "only this mutant, e.g. mut-05")
  .option("--top <n>", "suspects per mutant", Number, 3)
  .action(async (opts: { suite?: string; ref?: string; top: number }) => {
    const results = await localizeAll({ suite: opts.suite, mutant: opts.ref }, opts.top);
    if (!results.length) throw new Error("no suite has been run on both main and a mutant");
    for (const r of results) {
      console.log(`\n${r.mutant} / ${r.suite}: ${r.failing} failing test(s)`);
      if (!r.failing) console.log("  not detected: no test fails because of it");
      for (const s of r.suspects)
        console.log(
          `  ${s.failing}/${s.failingTotal}  ${label(s.tuple)}${s.impliesTrigger == null ? "" : s.impliesTrigger ? "  [implies trigger]" : "  [does not imply trigger]"}`,
        );
    }
  });

program
  .command("metrics")
  .description("Compute false positive rate and mutation score per suite")
  .action(async () => {
    const rows = await computeMetrics();
    const file = join(paths.report(), "metrics.csv");
    await writeCsv(file, rows);
    console.table(rows);
    console.log(`wrote ${rel(file)}`);
  });

program
  .command("report")
  .description("Write the HTML report to runs/report/index.html")
  .action(async () => {
    const file = join(paths.report(), "index.html");
    await writeText(file, renderHtml(await buildReport()));
    console.log(`wrote ${rel(file)}`);
  });

program.parseAsync().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
