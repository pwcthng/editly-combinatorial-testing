import { loadExecs, loadMutants, mutantFor } from "./metrics.js";
import type { ExecSummary } from "../schemas.js";
import { editlyModel } from "../ct/editly-model.js";
import { impliesTrigger, localize, type Suspect } from "../ct/localize.js";
import { ctTestId } from "../editly/mapper.js";
import { Space } from "../ct/model.js";
import { loadSuite } from "../ct/suite.js";
import { TRIGGERS } from "../ct/triggers.js";

export interface Localization {
  suite: string;
  mutant: string;
  failing: number;
  suspects: (Suspect & { impliesTrigger: boolean | null })[];
}

const failed = (status: string | undefined) => status === "failed" || status === "error";

export async function localizeAll(
  only?: { suite?: string; mutant?: string },
  top = 3,
): Promise<Localization[]> {
  const space = new Space(editlyModel);
  const [mutants, execs] = await Promise.all([loadMutants(), loadExecs()]);
  const results: Localization[] = [];
  const bySuite = new Map<string, ExecSummary[]>();
  for (const { summary } of execs) {
    bySuite.set(summary.suite, [...(bySuite.get(summary.suite) ?? []), summary]);
  }

  for (const [name, summaries] of [...bySuite].sort(([a], [b]) => a.localeCompare(b))) {
    if (only?.suite && only.suite !== name) continue;
    const main = summaries.find((s) => s.editly_ref === "main");
    if (!main) continue;
    const suite = await loadSuite(name);
    const status = (s: ExecSummary) => new Map(s.tests.map((t) => [t.test_id, t.status]));
    const onMain = status(main);
    const all = suite.rows.map((row, i) => ({ row, id: ctTestId(i) }));
    const usable = all.filter(({ id }) => onMain.get(id) === "passed");
    const suspectsFor = (faultId: string, rows: typeof all, verdicts: boolean[]) =>
      localize(
        space,
        rows.map(({ row }) => space.toIndices(row)),
        verdicts,
      )
        .slice(0, top)
        .map((s) => ({
          ...s,
          impliesTrigger: TRIGGERS[faultId]
            ? impliesTrigger(space, s.tuple, TRIGGERS[faultId]!)
            : null,
        }));

    for (const bug of mutants.filter((m) => m.kind === "real")) {
      if (only?.mutant && !bug.id.startsWith(only.mutant)) continue;
      const verdicts = all.map(({ id }) => failed(onMain.get(id)));
      results.push({
        suite: name,
        mutant: bug.id,
        failing: verdicts.filter(Boolean).length,
        suspects: suspectsFor(bug.id, all, verdicts),
      });
    }

    for (const summary of summaries) {
      const mutant = mutantFor(mutants, summary);
      if (!mutant || (only?.mutant && !mutant.id.startsWith(only.mutant))) continue;
      const onMutant = status(summary);
      const verdicts = usable.map(({ id }) => failed(onMutant.get(id)));
      results.push({
        suite: name,
        mutant: mutant.id,
        failing: verdicts.filter(Boolean).length,
        suspects: suspectsFor(mutant.id, usable, verdicts),
      });
    }
  }
  return results.sort((a, b) => a.mutant.localeCompare(b.mutant) || a.suite.localeCompare(b.suite));
}
