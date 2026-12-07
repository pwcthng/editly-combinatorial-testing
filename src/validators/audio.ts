import type { AssertionResult, RunResult } from "../schemas.js";
import { exec, execBuffer } from "../util.js";
import { assertion, errorResult, missingOutput, round } from "./assert.js";
import { probe } from "./media.js";

export interface Range {
  start?: number;
  end?: number;
}

export interface VolumeStats {
  meanDb: number;
  maxDb: number;
}

export interface Silence {
  start: number;
  end: number;
  duration: number;
}

function rangeArgs(range: Range = {}): string[] {
  const args: string[] = [];
  if (range.start !== undefined) args.push("-ss", range.start.toFixed(3));
  if (range.end !== undefined) args.push("-t", (range.end - (range.start ?? 0)).toFixed(3));
  return args;
}

const label = (range: Range = {}): string =>
  range.start !== undefined || range.end !== undefined
    ? `@${range.start ?? 0}-${range.end ?? "end"}s`
    : "";

export async function hasAudio(file: string): Promise<boolean> {
  return (await probe(file)).audioStreams > 0;
}

export async function volume(file: string, range?: Range): Promise<VolumeStats | null> {
  if (!(await hasAudio(file))) return null;
  const res = await exec("ffmpeg", [
    "-v",
    "info",
    ...rangeArgs(range),
    "-i",
    file,
    "-vn",
    "-af",
    "volumedetect",
    "-f",
    "null",
    "-",
  ]);
  const mean = res.stderr.match(/mean_volume:\s*(-?[\d.]+|-inf) dB/);
  const max = res.stderr.match(/max_volume:\s*(-?[\d.]+|-inf) dB/);
  if (!mean || !max) return { meanDb: -Infinity, maxDb: -Infinity };
  const parse = (v: string) => (v === "-inf" ? -Infinity : Number(v));
  return { meanDb: parse(mean[1]!), maxDb: parse(max[1]!) };
}

export async function silences(file: string, noiseDb = -50, minDuration = 0.3): Promise<Silence[]> {
  if (!(await hasAudio(file))) return [];
  const res = await exec("ffmpeg", [
    "-v",
    "info",
    "-i",
    file,
    "-vn",
    "-af",
    `silencedetect=noise=${noiseDb}dB:d=${minDuration}`,
    "-f",
    "null",
    "-",
  ]);
  const { duration } = await probe(file);
  const result: Silence[] = [];
  let start: number | undefined;
  for (const line of res.stderr.split("\n")) {
    const s = line.match(/silence_start:\s*(-?[\d.]+)/);
    const e = line.match(/silence_end:\s*(-?[\d.]+)/);
    if (s) start = Math.max(0, Number(s[1]));
    if (e && start !== undefined) {
      const end = Number(e[1]);
      result.push({ start: round(start), end: round(end), duration: round(end - start) });
      start = undefined;
    }
  }
  if (start !== undefined)
    result.push({ start: round(start), end: round(duration), duration: round(duration - start) });
  return result;
}

export async function toneFrequency(file: string, range?: Range): Promise<number | null> {
  if (!(await hasAudio(file))) return null;
  const sampleRate = 48_000;
  const pcm = await execBuffer("ffmpeg", [
    "-v",
    "error",
    ...rangeArgs(range),
    "-i",
    file,
    "-vn",
    "-ac",
    "1",
    "-ar",
    String(sampleRate),
    "-f",
    "f32le",
    "pipe:1",
  ]);
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 4));
  if (samples.length < sampleRate / 10) return null;
  let crossings = 0;
  let first = -1;
  let last = -1;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i - 1]! < 0 && samples[i]! >= 0) {
      crossings++;
      if (first < 0) first = i;
      last = i;
    }
  }
  if (crossings < 2) return null;
  return round(((crossings - 1) * sampleRate) / (last - first), 1);
}

export async function expectAudible(
  run: RunResult,
  opts: Range & { minMeanDb?: number } = {},
): Promise<AssertionResult> {
  const minMeanDb = opts.minMeanDb ?? -45;
  const name = `audible${label(opts)}`;
  const expected = { minMeanDb };
  const missing = missingOutput(run, "AUDIO", name, expected);
  if (missing) return missing;
  try {
    const stats = await volume(run.output_path, opts);
    if (!stats) return assertion(run, "AUDIO", name, expected, "no audio stream", false);
    return assertion(
      run,
      "AUDIO",
      name,
      expected,
      { meanDb: stats.meanDb },
      stats.meanDb >= minMeanDb,
    );
  } catch (err) {
    return errorResult(run, "AUDIO", name, expected, err);
  }
}

export async function expectSilent(
  run: RunResult,
  opts: Range & { maxMeanDb?: number } = {},
): Promise<AssertionResult> {
  const maxMeanDb = opts.maxMeanDb ?? -60;
  const name = `silent${label(opts)}`;
  const expected = { maxMeanDb };
  const missing = missingOutput(run, "AUDIO", name, expected);
  if (missing) return missing;
  try {
    const stats = await volume(run.output_path, opts);
    if (!stats) return assertion(run, "AUDIO", name, expected, "no audio stream", true);
    return assertion(
      run,
      "AUDIO",
      name,
      expected,
      { meanDb: stats.meanDb },
      stats.meanDb <= maxMeanDb,
    );
  } catch (err) {
    return errorResult(run, "AUDIO", name, expected, err);
  }
}

export async function expectFrequency(
  run: RunResult,
  hz: number,
  tolerance = 20,
  range?: Range,
): Promise<AssertionResult> {
  const name = `frequency${label(range)}`;
  const expected = { hz, tolerance };
  const missing = missingOutput(run, "AUDIO", name, expected);
  if (missing) return missing;
  try {
    const actual = await toneFrequency(run.output_path, range);
    return assertion(
      run,
      "AUDIO",
      name,
      expected,
      actual,
      actual !== null && Math.abs(actual - hz) <= tolerance,
    );
  } catch (err) {
    return errorResult(run, "AUDIO", name, expected, err);
  }
}

export async function expectHasAudio(run: RunResult, present = true): Promise<AssertionResult> {
  const missing = missingOutput(run, "AUDIO", "has_audio", present);
  if (missing) return missing;
  try {
    const actual = await hasAudio(run.output_path);
    return assertion(run, "AUDIO", "has_audio", present, actual, actual === present);
  } catch (err) {
    return errorResult(run, "AUDIO", "has_audio", present, err);
  }
}
