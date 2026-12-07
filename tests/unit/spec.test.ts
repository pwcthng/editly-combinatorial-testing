import { describe, expect, it } from "vitest";
import JSON5 from "json5";
import { config } from "../../src/config.js";
import { TestCase, type TestCaseInput } from "../../src/schemas.js";
import {
  buildSpec,
  outputExtension,
  resolveFixture,
  serializeSpec,
} from "../../src/editly/spec.js";

const make = (input: TestCaseInput["input"]): TestCase =>
  TestCase.parse({ test_id: "CT-001", title: "builder test", input, expected: { exit_code: 0 } });
const build = (input: TestCaseInput["input"]) =>
  buildSpec(make(input), "/out/x.mp4", { fixturesDir: "/fx" });

describe("buildSpec", () => {
  it("disables default transitions and copies output settings", () => {
    expect(
      build({
        width: 320,
        height: 240,
        fps: 25,
        clips: [{ duration: 1, layers: [{ type: "fill-color", color: "#FF0000" }] }],
      }),
    ).toEqual({
      outPath: "/out/x.mp4",
      width: 320,
      height: 240,
      fps: 25,
      defaults: { transition: null },
      clips: [{ duration: 1, layers: [{ type: "fill-color", color: "#FF0000" }] }],
    });
  });

  it("maps video, image and overlay layers to fixture paths", () => {
    const spec = build({
      clips: [
        {
          layers: [
            { type: "video", fixture: "red_2s.mp4", cutFrom: 0.5, resizeMode: "contain" },
            { type: "image", fixture: "red.png", resizeMode: "cover", zoomDirection: null },
            { type: "image-overlay", fixture: "blue.png", position: "center", width: 0.5 },
          ],
        },
      ],
    });
    expect(spec.clips[0]!.layers).toEqual([
      { type: "video", path: "/fx/videos/red_2s.mp4", cutFrom: 0.5, resizeMode: "contain" },
      { type: "image", path: "/fx/images/red.png", resizeMode: "cover", zoomDirection: null },
      { type: "image-overlay", path: "/fx/images/blue.png", position: "center", width: 0.5 },
    ]);
  });

  it("maps audio options", () => {
    const spec = build({
      audioFile: "tone_1000_2s.wav",
      keepSourceAudio: true,
      outputVolume: 0,
      clips: [{ duration: 1, layers: [{ type: "fill-color", color: "#000000" }] }],
    });
    expect(spec).toMatchObject({
      audioFilePath: "/fx/audio/tone_1000_2s.wav",
      keepSourceAudio: true,
      outputVolume: 0,
    });
  });

  it("is deterministic and serializes to JSON5", () => {
    const input = {
      clips: [{ duration: 1, layers: [{ type: "fill-color" as const, color: "#123456" }] }],
    };
    const a = serializeSpec(build(input));
    expect(serializeSpec(build(input))).toBe(a);
    expect(JSON5.parse(a)).toEqual(build(input));
  });

  it("resolves fixtures by extension and output extension by format", () => {
    expect(resolveFixture("a.mp4", "/f")).toBe("/f/videos/a.mp4");
    expect(resolveFixture("a.wav", "/f")).toBe("/f/audio/a.wav");
    expect(resolveFixture("a.png", "/f")).toBe("/f/images/a.png");
    const fill = [{ layers: [{ type: "fill-color" as const, color: "#000000" }] }];
    expect(outputExtension(make({ outFormat: "gif", clips: fill }))).toBe("gif");
    expect(outputExtension(make({ clips: fill }))).toBe("mp4");
  });

  it("writes fixture paths relative to the repo root", () => {
    const spec = buildSpec(
      make({ clips: [{ layers: [{ type: "video", fixture: "red_2s.mp4" }] }] }),
      "/out/x.mp4",
      { fixturesDir: config.fixturesDir },
    );
    expect(spec.clips[0]!.layers[0]!.path).toBe("fixtures/videos/red_2s.mp4");
  });
});
