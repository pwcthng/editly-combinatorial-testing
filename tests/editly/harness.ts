import { join } from "node:path";
import { describe, it } from "vitest";
import { paths } from "../../src/config.js";
import { buildCase, fixtureIndex } from "../../src/editly/mapper.js";
import { loadSuite } from "../../src/ct/suite.js";
import { loadManifest } from "../../src/editly/fixtures.js";
import { runSpec } from "../../src/editly/run.js";
import { writeSpec } from "../../src/editly/spec.js";
import { assertAll, assertionsFor } from "../../src/validators/index.js";

export async function defineCtSuite(): Promise<void> {
  const name = process.env.QC_CT_SUITE;
  if (!name) {
    describe.skip("combinatorial suite (run through: pnpm cli test --suite <name>)", () => {
      it("needs QC_CT_SUITE", () => {});
    });
    return;
  }
  const [suite, manifest] = await Promise.all([loadSuite(name), loadManifest()]);
  const fixtures = fixtureIndex(manifest);
  const execDir = paths.exec();
  describe(name, () => {
    suite.rows.forEach((row, index) => {
      const tc = buildCase(row, index, fixtures);
      it(`${tc.test_id} ${tc.title}`, async () => {
        const { specPath } = await writeSpec(tc, join(execDir, "specs"), join(execDir, "out"));
        const run = await runSpec(tc.test_id, specPath);
        await assertAll(assertionsFor(run, tc));
      }, 180_000);
    });
  });
}
