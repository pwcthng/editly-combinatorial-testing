import { beforeAll, describe, expect, it } from "vitest";
import { editlyModel } from "../../src/ct/editly-model.js";
import { ipog } from "../../src/ct/ipog.js";
import { impliesTrigger, localize } from "../../src/ct/localize.js";
import {
  buildCase,
  buildExpected,
  buildInput,
  fixtureIndex,
  type Fixtures,
} from "../../src/editly/mapper.js";
import { Space, type Row } from "../../src/ct/model.js";
import { TRIGGERS } from "../../src/ct/triggers.js";
import { loadManifest } from "../../src/editly/fixtures.js";
import { loadMutants } from "../../src/analysis/metrics.js";
import { buildSpec } from "../../src/editly/spec.js";

const base: Row = {
  media: "video_red",
  size: "auto",
  fps: "auto",
  resizeMode: "auto",
  duration: "auto",
  cutFrom: "0",
  clips: "1",
  overlay: "none",
  audio: "none",
  outputVolume: "auto",
  format: "mp4",
};
const row = (patch: Partial<Row>): Row => ({ ...base, ...patch }) as Row;

let fixtures: Fixtures;
beforeAll(async () => {
  fixtures = fixtureIndex(await loadManifest());
});

describe("oracle: size, fps, duration", () => {
  it.each([
    [{}, 320, 240],
    [{ media: "video_blue30", size: "w320" }, 320, 180],
    [{ media: "video_wide", format: "gif" }, 320, 80],
    [{ media: "image_red", format: "gif" }, 320, 320],
    [{ media: "fill" }, 640, 640],
    [{ media: "image_red", size: "w320" }, 320, 320],
    [{ media: "video_wide", size: "360x360" }, 360, 360],
  ])("%o -> %ix%i", (patch, width, height) => {
    const e = buildExpected(row(patch), fixtures);
    expect([e.width, e.height]).toEqual([width, height]);
  });

  it.each([
    [{ media: "video_blue30" }, 30],
    [{ media: "video_blue30", format: "gif" }, 10],
    [{ media: "fill" }, 25],
    [{ fps: "15" }, 15],
    [{ fps: "15", format: "gif" }, undefined],
  ])("%o -> fps %s", (patch, fps) => {
    expect(buildExpected(row(patch), fixtures).fps).toBe(fps);
  });

  it.each([
    [{}, 2],
    [{ cutFrom: "0.5" }, 1.5],
    [{ duration: "1.5" }, 1.5],
    [{ media: "image_red", clips: "2" }, 5],
  ])("%o -> %ss", (patch, seconds) => {
    expect(buildExpected(row(patch), fixtures).duration_seconds).toBe(seconds);
  });
});

describe("oracle: frames", () => {
  const checks = (patch: Partial<Row>) =>
    (buildExpected(row(patch), fixtures).frame_checks ?? []).map(
      (c) => `${c.time}:${c.region}:${c.color}`,
    );

  it("expects black bars above a wide video in contain mode", () => {
    expect(checks({ media: "video_wide", resizeMode: "contain", size: "360x360" })).toEqual([
      "1:center:#FF00FF",
      "1:top:#000000",
    ]);
  });

  it("skips the blurred border of contain-blur and fills the frame in cover", () => {
    expect(checks({ media: "video_wide", size: "360x360" })).toEqual(["1:center:#FF00FF"]);
    expect(checks({ media: "video_wide", size: "360x360", resizeMode: "cover" })).toEqual([
      "1:center:#FF00FF",
      "1:top:#FF00FF",
    ]);
  });

  it("expects the overlay in the center and the second clip after the first", () => {
    expect(checks({ overlay: "image", clips: "2" })).toEqual([
      "1:center:#0000FF",
      "1:top:#FF0000",
      "2.5:center:#FFFF00",
    ]);
  });
});

describe("oracle: audio", () => {
  const audio = (patch: Partial<Row>) => buildExpected(row(patch), fixtures).audio;

  it("has no audio without sources or in GIF output", () => {
    expect(audio({})).toEqual({ present: false });
    expect(audio({ format: "gif" })).toEqual({ present: false });
  });

  it("mutes everything when outputVolume is 0 and background audio is mixed", () => {
    expect(audio({ audio: "music", outputVolume: "0" })).toEqual({
      present: true,
      silent_ranges: [{ start: 0.2, end: 1.8 }],
    });
  });

  it("hears the 1000 Hz background tone until it ends", () => {
    expect(audio({ media: "image_red", audio: "music", outputVolume: "0.5" })).toMatchObject({
      present: true,
      audible_ranges: [{ start: 0.2, end: 1.8 }],
      silent_ranges: [{ start: 2.2, end: 3.8 }],
      frequency_hz: 1000,
    });
  });

  it("keeps the 440 Hz source tone and ignores outputVolume without mixing", () => {
    expect(audio({ audio: "source", outputVolume: "0", clips: "2" })).toMatchObject({
      audible_ranges: [{ start: 0.2, end: 1.8 }],
      silent_ranges: [{ start: 2.2, end: 2.8 }],
      frequency_hz: 440,
    });
  });

  it("expects a silent stream from a video with a silent audio track", () => {
    expect(audio({ media: "video_blue30", audio: "source" })).toMatchObject({
      present: true,
      audible_ranges: [],
      silent_ranges: [{ start: 0.2, end: 1.8 }],
    });
  });
});

describe("mapper", () => {
  it("builds an Editly spec with an unzoomed image and a centered overlay", () => {
    const tc = buildCase(row({ media: "image_red", overlay: "image" }), 0, fixtures);
    const spec = buildSpec(tc, "/out/x.mp4", { fixturesDir: "/fx" });
    expect(tc.test_id).toBe("CT-001");
    expect(spec.clips[0]!.layers).toEqual([
      { type: "image", path: "/fx/images/red.png", zoomDirection: null },
      { type: "image-overlay", path: "/fx/images/blue.png", position: "center", width: 0.5 },
    ]);
  });

  it("maps audio options", () => {
    expect(buildInput(row({ audio: "source+music", outputVolume: "0.5" }))).toMatchObject({
      keepSourceAudio: true,
      audioFile: "tone_1000_2s.wav",
      outputVolume: 0.5,
    });
  });

  it("turns every row of the 3-way suite into a valid test case", () => {
    const space = new Space(editlyModel);
    const rows = ipog(space, 3).map((r) => space.toRow(r));
    expect(rows.map((r, i) => buildCase(r, i, fixtures).test_id)).toHaveLength(rows.length);
  });
});

describe("triggers and localization", () => {
  const space = new Space(editlyModel);
  const t2 = ipog(space, 2);
  const t3 = ipog(space, 3);

  it("defines a trigger for every mutant in mutants/mutants.json", async () => {
    const ids = (await loadMutants()).map((m) => m.id);
    expect(ids).toEqual(Object.keys(TRIGGERS));
  });

  it("every mutant trigger is hit by the 3-way suite", () => {
    for (const [id, trigger] of Object.entries(TRIGGERS))
      expect(
        t3.some((r) => trigger(space.toRow(r))),
        id,
      ).toBe(true);
  });

  it("localizes the mut-05 interaction from simulated verdicts", () => {
    const failed = t3.map((r) => TRIGGERS["mut-05"]!(space.toRow(r)));
    const [first, second] = localize(space, t3, failed);
    expect(first!.tuple).toEqual({ audio: "music", outputVolume: "0" });
    expect(first!.failing + second!.failing).toBe(first!.failingTotal);
    expect(impliesTrigger(space, second!.tuple, TRIGGERS["mut-05"]!)).toBe(true);
  });

  it("reports nothing when no test fails", () => {
    expect(
      localize(
        space,
        t2,
        t2.map(() => false),
      ),
    ).toEqual([]);
  });
});
