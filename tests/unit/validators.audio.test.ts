import { describe, expect, it } from "vitest";
import { loadManifest } from "../../src/editly/fixtures.js";
import {
  expectAudible,
  expectFrequency,
  expectHasAudio,
  expectSilent,
  silences,
  toneFrequency,
  volume,
} from "../../src/validators/index.js";
import { fakeRun, fixture } from "./helpers.js";

describe("audio validators", () => {
  it("measures volume and frequency of tone fixtures", async () => {
    const manifest = await loadManifest();
    for (const f of manifest.fixtures.filter((x) => x.audio?.frequency_hz)) {
      const stats = await volume(fixture(f.path));
      expect(stats!.meanDb, f.name).toBeCloseTo(f.audio!.mean_volume_db!, 0);
      expect(stats!.maxDb, f.name).toBeCloseTo(f.audio!.max_volume_db!, 0);
      const hz = await toneFrequency(fixture(f.path));
      expect(Math.abs(hz! - f.audio!.frequency_hz!), f.name).toBeLessThanOrEqual(5);
    }
  });

  it("red_2s.mp4 has audible 440 Hz audio", async () => {
    const run = fakeRun(fixture("videos/red_2s.mp4"));
    expect((await expectHasAudio(run)).passed).toBe(true);
    expect((await expectAudible(run)).passed).toBe(true);
    expect((await expectFrequency(run, 440, 10)).passed).toBe(true);
    expect((await expectFrequency(run, 1000, 10)).passed).toBe(false);
    expect((await expectSilent(run)).passed).toBe(false);
  });

  it("detects a silent audio track", async () => {
    const run = fakeRun(fixture("videos/blue_2s_30fps.mp4"));
    expect((await expectHasAudio(run)).passed).toBe(true);
    expect((await expectSilent(run)).passed).toBe(true);
    expect((await expectAudible(run)).passed).toBe(false);
    const ranges = await silences(fixture("videos/blue_2s_30fps.mp4"));
    expect(ranges).toHaveLength(1);
    expect(ranges[0]!.duration).toBeCloseTo(2, 1);
  });

  it("measures a sub-range", async () => {
    const run = fakeRun(fixture("audio/tone_1000_2s.wav"));
    expect((await expectAudible(run, { start: 0.5, end: 1 })).passed).toBe(true);
    expect((await expectFrequency(run, 1000, 10, { start: 1, end: 1.8 })).passed).toBe(true);
  });

  it("treats a video without an audio stream as silent and not audible", async () => {
    const run = fakeRun(fixture("videos/magenta_wide_2s.mp4"));
    expect((await expectHasAudio(run, false)).passed).toBe(true);
    expect((await expectSilent(run)).passed).toBe(true);
    expect((await expectAudible(run)).passed).toBe(false);
  });
});
