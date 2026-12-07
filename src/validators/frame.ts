import sharp from "sharp";
import type { AssertionResult, RunResult } from "../schemas.js";
import { execBuffer } from "../util.js";
import { assertion, errorResult, missingOutput } from "./assert.js";
import { probe } from "./media.js";

export type Region = "center" | "top" | "bottom";

export interface Rgb {
  r: number;
  g: number;
  b: number;
  hex: string;
}

export const REGIONS: Record<Region, { x: number; y: number; w: number; h: number }> = {
  center: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 },
  top: { x: 0.4, y: 0.02, w: 0.2, h: 0.1 },
  bottom: { x: 0.4, y: 0.88, w: 0.2, h: 0.1 },
};

export function toHex({ r, g, b }: { r: number; g: number; b: number }): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function parseHex(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.replace("#", ""), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function colorDistance(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): number {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
}

export async function frameAt(file: string, time: number): Promise<Buffer> {
  const { duration } = await probe(file);
  const t = Math.max(0, Math.min(time, duration - 0.05));
  return execBuffer("ffmpeg", [
    "-v",
    "error",
    "-ss",
    t.toFixed(3),
    "-i",
    file,
    "-frames:v",
    "1",
    "-f",
    "image2pipe",
    "-c:v",
    "png",
    "pipe:1",
  ]);
}

export async function regionColor(png: Buffer, region: Region = "center"): Promise<Rgb> {
  const img = sharp(png).removeAlpha();
  const { width = 0, height = 0 } = await img.metadata();
  const box = REGIONS[region];
  const left = Math.floor(width * box.x);
  const top = Math.floor(height * box.y);
  const w = Math.max(1, Math.floor(width * box.w));
  const h = Math.max(1, Math.floor(height * box.h));
  const { data, info } = await img
    .extract({ left, top, width: w, height: h })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const sums = [0, 0, 0];
  const pixels = info.width * info.height;
  for (let i = 0; i < data.length; i += info.channels) {
    sums[0]! += data[i]!;
    sums[1]! += data[i + 1]!;
    sums[2]! += data[i + 2]!;
  }
  const [r, g, b] = sums.map((s) => Math.round(s / pixels)) as [number, number, number];
  return { r, g, b, hex: toHex({ r, g, b }) };
}

export async function colorAt(file: string, time: number, region: Region = "center"): Promise<Rgb> {
  return regionColor(await frameAt(file, time), region);
}

export async function expectColor(
  run: RunResult,
  time: number,
  color: string,
  opts: { region?: Region; tolerance?: number } = {},
): Promise<AssertionResult> {
  const region = opts.region ?? "center";
  const tolerance = opts.tolerance ?? 20;
  const name = `color@${time}s:${region}`;
  const expected = { color: color.toUpperCase(), tolerance };
  const missing = missingOutput(run, "FRAME", name, expected);
  if (missing) return missing;
  try {
    const actual = await colorAt(run.output_path, time, region);
    const distance = colorDistance(actual, parseHex(color));
    return assertion(
      run,
      "FRAME",
      name,
      expected,
      { color: actual.hex, distance },
      distance <= tolerance,
    );
  } catch (err) {
    return errorResult(run, "FRAME", name, expected, err);
  }
}
