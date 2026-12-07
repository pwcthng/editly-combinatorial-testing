import { describe, expect, it } from "vitest";
import { loadManifest } from "../../src/editly/fixtures.js";
import {
  expectDecodable,
  expectDuration,
  expectExit,
  expectFps,
  expectSize,
  probe,
} from "../../src/validators/index.js";
import { fakeRun, fixture } from "./helpers.js";

describe("meta validators", () => {
  it("probe matches manifest values for every video fixture", async () => {
    const manifest = await loadManifest();
    for (const f of manifest.fixtures.filter((x) => x.kind === "video")) {
      const meta = await probe(fixture(f.path));
      expect(meta.duration, f.name).toBeCloseTo(f.duration!, 1);
      expect(meta.width, f.name).toBe(f.width);
      expect(meta.height, f.name).toBe(f.height);
      expect(meta.fps, f.name).toBeCloseTo(f.fps!, 2);
      expect(meta.audioStreams, f.name).toBe(f.audio === null ? 0 : 1);
    }
  });

  it("red_2s.mp4 lasts 2 seconds at 320x240 25fps", async () => {
    const run = fakeRun(fixture("videos/red_2s.mp4"));
    expect((await expectDuration(run, 2, 0.1)).passed).toBe(true);
    expect((await expectSize(run, 320, 240)).passed).toBe(true);
    expect((await expectFps(run, 25)).passed).toBe(true);
    expect((await expectDecodable(run)).passed).toBe(true);
  });

  it("reports mismatches as failed assertions instead of throwing", async () => {
    const run = fakeRun(fixture("videos/red_2s.mp4"));
    const duration = await expectDuration(run, 3, 0.1);
    expect(duration).toMatchObject({ passed: false, layer: "META", name: "duration" });
    expect((await expectSize(run, 640, 480)).passed).toBe(false);
    expect((await expectFps(run, 30)).passed).toBe(false);
  });

  it("fails all META checks when the render produced no output", async () => {
    const run = fakeRun("/nonexistent/out.mp4", { exit_code: 1 });
    const results = await Promise.all([
      expectDuration(run, 2),
      expectSize(run, 1, 1),
      expectDecodable(run),
    ]);
    expect(results.every((r) => !r.passed)).toBe(true);
    expect(results[0]!.message).toMatch(/no output file/);
  });

  it("detects a corrupt file", async () => {
    const { writeFile, mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = await mkdtemp(join(tmpdir(), "qc-"));
    const file = join(dir, "broken.mp4");
    await writeFile(file, Buffer.alloc(2048, 7));
    expect((await expectDecodable(fakeRun(file))).passed).toBe(false);
  });
});

describe("exit validator", () => {
  it("checks the exit code", () => {
    expect(expectExit(fakeRun("x"), 0)).toMatchObject({ passed: true, layer: "EXIT", actual: 0 });
    expect(expectExit(fakeRun("x", { exit_code: 1 }), 0).passed).toBe(false);
  });

  it("fails on timeout even if the code matches", () => {
    const run = fakeRun("x", { exit_code: -1, timed_out: true });
    expect(expectExit(run, -1).passed).toBe(false);
  });
});
