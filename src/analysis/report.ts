import { localizeAll } from "./fault-localization.js";
import { coverageCurve } from "../ct/coverage.js";
import { editlyModel } from "../ct/editly-model.js";
import { Space, validTuples } from "../ct/model.js";
import { loadSuites, suiteRows } from "../ct/suite.js";
import { seedStudy } from "../ct/study.js";
import { triggerHits } from "../ct/triggers.js";
import { computeMetrics, killMatrix, loadMutants } from "./metrics.js";
import type { ReportData } from "./html.js";

const STRENGTHS = [1, 2, 3];

export async function buildReport(seeds = 20): Promise<ReportData> {
  const space = new Space(editlyModel);
  const [suites, mutants, kills, metrics, localizations] = await Promise.all([
    loadSuites(),
    loadMutants(),
    killMatrix(),
    computeMetrics(),
    localizeAll(),
  ]);
  const order = (name: string) => [/^t\d$/, /^t\d-s/, /^random/].findIndex((re) => re.test(name));
  suites.sort(
    (a, b) =>
      order(a.name) - order(b.name) || a.name.localeCompare(b.name, "en", { numeric: true }),
  );

  return {
    model: {
      parameters: space.size,
      total: space.totalCombinations(),
      valid: space.countValid(),
      tuples: Object.fromEntries(STRENGTHS.map((t) => [`t${t}`, validTuples(space, t).length])),
    },
    suites: suites.map((s) => {
      const rows = suiteRows(space, s);
      const curves = Object.fromEntries(
        STRENGTHS.map((t) => [`t${t}`, coverageCurve(space, rows, t).map((c) => c.ratio)]),
      );
      return {
        name: s.name,
        rows: s.rows.length,
        generation_ms: s.generation_ms,
        coverage: Object.fromEntries(Object.entries(curves).map(([t, c]) => [t, c.at(-1) ?? 0])),
        curves,
      };
    }),
    triggers: mutants.map((m) => ({
      mutant: m.id,
      trigger: m.trigger,
      hits: Object.fromEntries(suites.map((s) => [s.name, triggerHits(m.id, s.rows)])),
    })),
    kills,
    metrics,
    localizations,
    study: seedStudy(space, seeds),
    mutantIds: mutants.map((m) => m.id),
  };
}
