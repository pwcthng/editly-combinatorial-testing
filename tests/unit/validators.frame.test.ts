import { describe, expect, it } from "vitest";
import { loadManifest } from "../../src/editly/fixtures.js";
import {
  colorAt,
  colorDistance,
  expectColor,
  parseHex,
  toHex,
} from "../../src/validators/index.js";
import { fakeRun, fixture } from "./helpers.js";

describe("frame validators", () => {
  it("hex helpers round-trip", () => {
    expect(toHex(parseHex("#12abEF"))).toBe("#12ABEF");
    expect(colorDistance(parseHex("#FF0000"), parseHex("#F00A00"))).toBe(15);
  });

  it("reads the solid color of every video fixture within tolerance", async () => {
    const manifest = await loadManifest();
    for (const f of manifest.fixtures.filter((x) => x.kind === "video")) {
      for (const region of ["center", "top", "bottom"] as const) {
        const rgb = await colorAt(fixture(f.path), f.duration! / 2, region);
        expect(
          colorDistance(rgb, parseHex(f.color!)),
          `${f.name} ${region} ${rgb.hex}`,
        ).toBeLessThanOrEqual(20);
      }
    }
  });

  it("red_2s.mp4 is red, not blue", async () => {
    const run = fakeRun(fixture("videos/red_2s.mp4"));
    expect((await expectColor(run, 1, "#FF0000")).passed).toBe(true);
    const wrong = await expectColor(run, 1, "#0000FF");
    expect(wrong.passed).toBe(false);
    expect(wrong.layer).toBe("FRAME");
  });

  it("clamps sampling time past the end of the video", async () => {
    const run = fakeRun(fixture("videos/red_2s.mp4"));
    expect((await expectColor(run, 10, "#FF0000")).passed).toBe(true);
  });

  it("reads image fixtures", async () => {
    const rgb = await colorAt(fixture("images/blue.png"), 0);
    expect(colorDistance(rgb, parseHex("#0000FF"))).toBeLessThanOrEqual(2);
  });
});
