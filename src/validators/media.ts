import { statSync } from "node:fs";
import type { AssertionResult, RunResult } from "../schemas.js";
import { exec } from "../util.js";
import { assertion, errorResult, missingOutput, round } from "./assert.js";

export interface MediaMeta {
  duration: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoStreams: number;
  audioStreams: number;
  videoCodec: string | null;
  audioCodec: string | null;
  formatName: string;
}

interface FfprobeStream {
  codec_type: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  duration?: string;
}

const probeCache = new Map<string, MediaMeta>();

function parseRate(rate?: string): number | null {
  if (!rate) return null;
  const [n, d] = rate.split("/").map(Number);
  if (!n || !d) return null;
  return n / d;
}

export async function probe(file: string): Promise<MediaMeta> {
  const key = `${file}:${statSync(file).mtimeMs}`;
  const hit = probeCache.get(key);
  if (hit) return hit;

  const res = await exec("ffprobe", [
    "-v",
    "error",
    "-show_format",
    "-show_streams",
    "-of",
    "json",
    file,
  ]);
  if (res.code !== 0) throw new Error(`ffprobe failed: ${res.stderr.trim()}`);
  const data = JSON.parse(res.stdout) as {
    streams: FfprobeStream[];
    format: { duration?: string; format_name: string };
  };
  const video = data.streams.find((s) => s.codec_type === "video");
  const audio = data.streams.find((s) => s.codec_type === "audio");
  const meta: MediaMeta = {
    duration: Number(data.format.duration ?? video?.duration ?? 0),
    width: video?.width ?? null,
    height: video?.height ?? null,
    fps: parseRate(video?.avg_frame_rate) ?? parseRate(video?.r_frame_rate),
    videoStreams: data.streams.filter((s) => s.codec_type === "video").length,
    audioStreams: data.streams.filter((s) => s.codec_type === "audio").length,
    videoCodec: video?.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    formatName: data.format.format_name,
  };
  probeCache.set(key, meta);
  return meta;
}

export async function expectDuration(
  run: RunResult,
  seconds: number,
  tolerance = 0.1,
): Promise<AssertionResult> {
  const expected = { seconds, tolerance };
  const missing = missingOutput(run, "META", "duration", expected);
  if (missing) return missing;
  try {
    const { duration } = await probe(run.output_path);
    return assertion(
      run,
      "META",
      "duration",
      expected,
      round(duration),
      Math.abs(duration - seconds) <= tolerance,
    );
  } catch (err) {
    return errorResult(run, "META", "duration", expected, err);
  }
}

export async function expectSize(
  run: RunResult,
  width: number,
  height: number,
): Promise<AssertionResult> {
  const expected = { width, height };
  const missing = missingOutput(run, "META", "size", expected);
  if (missing) return missing;
  try {
    const meta = await probe(run.output_path);
    const actual = { width: meta.width, height: meta.height };
    return assertion(
      run,
      "META",
      "size",
      expected,
      actual,
      meta.width === width && meta.height === height,
    );
  } catch (err) {
    return errorResult(run, "META", "size", expected, err);
  }
}

export async function expectFps(
  run: RunResult,
  fps: number,
  tolerance = 0.01,
): Promise<AssertionResult> {
  const expected = { fps, tolerance };
  const missing = missingOutput(run, "META", "fps", expected);
  if (missing) return missing;
  try {
    const meta = await probe(run.output_path);
    const actual = meta.fps === null ? null : round(meta.fps);
    return assertion(
      run,
      "META",
      "fps",
      expected,
      actual,
      actual !== null && Math.abs(actual - fps) <= tolerance,
    );
  } catch (err) {
    return errorResult(run, "META", "fps", expected, err);
  }
}

export function expectExit(run: RunResult, code: number): AssertionResult {
  const passed = !run.timed_out && run.exit_code === code;
  return assertion(
    run,
    "EXIT",
    "exit_code",
    code,
    run.exit_code,
    passed,
    run.timed_out ? "timed out" : undefined,
  );
}

export async function decodeErrors(file: string): Promise<string> {
  const res = await exec("ffmpeg", ["-v", "error", "-i", file, "-f", "null", "-"], {
    timeoutMs: 120_000,
  });
  if (res.code !== 0) return res.stderr.trim() || `ffmpeg exited ${res.code}`;
  return res.stderr.trim();
}

export async function expectDecodable(run: RunResult): Promise<AssertionResult> {
  const missing = missingOutput(run, "META", "decodable", true);
  if (missing) return missing;
  const errors = await decodeErrors(run.output_path);
  return assertion(
    run,
    "META",
    "decodable",
    true,
    errors === "" ? true : errors.slice(0, 1000),
    errors === "",
  );
}
