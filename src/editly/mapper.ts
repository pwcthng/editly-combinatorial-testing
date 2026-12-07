import type { Fixture, Manifest } from "./fixtures.js";
import { TestCase, type Layer, type TestCaseInput } from "../schemas.js";
import { REGIONS, type Region } from "../validators/frame.js";
import type { Row } from "../ct/model.js";

type MediaKind = "video" | "image" | "fill";

export const MEDIA: Record<string, { kind: MediaKind; fixture?: string; color?: string }> = {
  video_red: { kind: "video", fixture: "red_2s.mp4" },
  video_blue30: { kind: "video", fixture: "blue_2s_30fps.mp4" },
  video_wide: { kind: "video", fixture: "magenta_wide_2s.mp4" },
  image_red: { kind: "image", fixture: "red.png" },
  image_wide: { kind: "image", fixture: "magenta_wide.png" },
  fill: { kind: "fill", color: "#00FF00" },
};

export const SIZES: Record<string, { width?: number; height?: number }> = {
  auto: {},
  w320: { width: 320 },
  "320x240": { width: 320, height: 240 },
  "360x360": { width: 360, height: 360 },
};

export const OVERLAY = { fixture: "blue.png", width: 0.5 };
export const MUSIC = "tone_1000_2s.wav";
export const SECOND_CLIP = { duration: 1, color: "#FFFF00" };
export const DEFAULT_CLIP_DURATION = 4;

const BLACK = "#000000";
const EDGE_MARGIN = 2;
const AUDIO_MARGIN = 0.2;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Fixtures {
  get(name: string): Fixture;
}

export function fixtureIndex(manifest: Manifest): Fixtures {
  const byName = new Map(manifest.fixtures.map((f) => [f.name, f]));
  return {
    get(name) {
      const fixture = byName.get(name);
      if (!fixture) throw new Error(`fixture ${name} is not in fixtures/manifest.json`);
      return fixture;
    },
  };
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (value: string | undefined) =>
  value === undefined || value === "auto" ? undefined : Number(value);

export function ctTestId(index: number): string {
  return `CT-${String(index + 1).padStart(3, "0")}`;
}

export function rowTitle(row: Row): string {
  return Object.entries(row)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
}

export function buildInput(row: Row): TestCaseInput["input"] {
  const media = MEDIA[row.media!]!;
  const resizeMode =
    row.resizeMode === "auto" ? undefined : (row.resizeMode as "contain" | "cover" | "stretch");
  const main: Layer =
    media.kind === "video"
      ? {
          type: "video",
          fixture: media.fixture!,
          cutFrom: num(row.cutFrom) || undefined,
          resizeMode,
        }
      : media.kind === "image"
        ? { type: "image", fixture: media.fixture!, resizeMode, zoomDirection: null }
        : { type: "fill-color", color: media.color! };
  const layers: Layer[] = [main];
  if (row.overlay === "image")
    layers.push({
      type: "image-overlay",
      fixture: OVERLAY.fixture,
      position: "center",
      width: OVERLAY.width,
    });

  const clips: TestCaseInput["input"]["clips"] = [{ duration: num(row.duration), layers }];
  if (row.clips === "2")
    clips.push({
      duration: SECOND_CLIP.duration,
      layers: [{ type: "fill-color", color: SECOND_CLIP.color }],
    });

  const audio = row.audio ?? "none";
  return {
    ...SIZES[row.size!],
    fps: num(row.fps),
    outFormat: row.format === "gif" ? "gif" : "mp4",
    clips,
    keepSourceAudio: audio.includes("source") || undefined,
    audioFile: audio.includes("music") ? MUSIC : undefined,
    outputVolume: num(row.outputVolume),
  };
}

export function expectedSize(
  row: Row,
  video: Fixture | undefined,
): { width: number; height: number } {
  const isGif = row.format === "gif";
  const { width: requestedWidth, height: requestedHeight } = SIZES[row.size!]!;
  const desiredWidth = requestedWidth ?? (isGif ? 320 : undefined);
  const roundDimension = (v: number) => (isGif ? Math.round(v) : Math.round(v / 2) * 2);

  let width: number;
  let height: number;
  if (video?.width && video.height) {
    if (desiredWidth) {
      width = desiredWidth;
      height = roundDimension((video.height / video.width) * desiredWidth);
    } else {
      width = video.width;
      height = video.height;
    }
  } else if (desiredWidth) {
    width = desiredWidth;
    height = desiredWidth;
  } else {
    width = 640;
    height = 640;
  }
  if (requestedWidth && requestedHeight) {
    width = requestedWidth;
    height = requestedHeight;
  }
  if (!isGif) {
    width = Math.max(2, width);
    height = Math.max(2, height);
  }
  return { width, height };
}

export function expectedFps(row: Row, video: Fixture | undefined): number {
  return num(row.fps) ?? (row.format === "gif" ? 10 : (video?.fps ?? 25));
}

export function firstClipDuration(row: Row, video: Fixture | undefined): number {
  return (
    num(row.duration) ??
    (video ? video.duration! - Number(row.cutFrom ?? 0) : DEFAULT_CLIP_DURATION)
  );
}

function regionRect(region: Region, width: number, height: number): Rect {
  const box = REGIONS[region];
  const x0 = Math.floor(width * box.x);
  const y0 = Math.floor(height * box.y);
  return {
    x0,
    y0,
    x1: x0 + Math.max(1, Math.floor(width * box.w)),
    y1: y0 + Math.max(1, Math.floor(height * box.h)),
  };
}

function centered(w: number, h: number, width: number, height: number): Rect {
  return {
    x0: (width - w) / 2,
    y0: (height - h) / 2,
    x1: (width + w) / 2,
    y1: (height + h) / 2,
  };
}

function containRect(mediaW: number, mediaH: number, width: number, height: number): Rect {
  const aspect = mediaW / mediaH;
  return width / mediaW > height / mediaH
    ? centered(Math.round(height * aspect), height, width, height)
    : centered(width, Math.round(width / aspect), width, height);
}

const inside = (r: Rect, outer: Rect) =>
  r.x0 >= outer.x0 + EDGE_MARGIN &&
  r.y0 >= outer.y0 + EDGE_MARGIN &&
  r.x1 <= outer.x1 - EDGE_MARGIN &&
  r.y1 <= outer.y1 - EDGE_MARGIN;

const disjoint = (r: Rect, outer: Rect) =>
  r.x1 <= outer.x0 - EDGE_MARGIN ||
  r.x0 >= outer.x1 + EDGE_MARGIN ||
  r.y1 <= outer.y0 - EDGE_MARGIN ||
  r.y0 >= outer.y1 + EDGE_MARGIN;

export function expectedRegionColor(
  row: Row,
  fixtures: Fixtures,
  region: Region,
  size: { width: number; height: number },
): string | undefined {
  const { width, height } = size;
  const target = regionRect(region, width, height);

  if (row.overlay === "image") {
    const overlay = fixtures.get(OVERLAY.fixture);
    const w = width * OVERLAY.width;
    const rect = centered(w, (w * overlay.height!) / overlay.width!, width, height);
    if (inside(target, rect)) return overlay.color;
    if (!disjoint(target, rect)) return undefined;
  }

  const media = MEDIA[row.media!]!;
  if (media.kind === "fill") return media.color;
  const fixture = fixtures.get(media.fixture!);
  const mode = row.resizeMode === "auto" ? "contain-blur" : row.resizeMode;
  if (mode === "cover" || mode === "stretch") return fixture.color;

  const rect = containRect(fixture.width!, fixture.height!, width, height);
  if (inside(target, rect)) return fixture.color;
  if (disjoint(target, rect) && mode === "contain") return BLACK;
  return undefined;
}

function expectedAudio(
  row: Row,
  fixtures: Fixtures,
  video: Fixture | undefined,
  d1: number,
  total: number,
): NonNullable<TestCaseInput["expected"]["audio"]> {
  const audio = row.audio ?? "none";
  if (row.format === "gif" || audio === "none") return { present: false };

  const range = (start: number, end: number) => ({
    start: round3(start + AUDIO_MARGIN),
    end: round3(end - AUDIO_MARGIN),
  });
  const music = audio.includes("music") ? fixtures.get(MUSIC) : undefined;
  const sourceHz = audio.includes("source") ? video?.audio?.frequency_hz : undefined;

  if (music && num(row.outputVolume) === 0)
    return { present: true, silent_ranges: [range(0, total)] };

  const musicEnd = music ? Math.min(total, music.duration!) : 0;
  const audibleEnd = Math.max(musicEnd, sourceHz ? d1 : 0);
  const audible_ranges = music ? [range(0, musicEnd)] : sourceHz ? [range(0, d1)] : [];
  const silent_ranges = total - audibleEnd >= 3 * AUDIO_MARGIN ? [range(audibleEnd, total)] : [];

  const tempoChanged = video
    ? Math.abs(d1 - (video.duration! - Number(row.cutFrom))) > 0.01
    : false;
  const frequency_hz =
    music && !sourceHz
      ? music.audio?.frequency_hz
      : sourceHz && !music && !tempoChanged
        ? sourceHz
        : undefined;

  return { present: true, audible_ranges, silent_ranges, frequency_hz };
}

export function buildExpected(row: Row, fixtures: Fixtures): TestCaseInput["expected"] {
  const media = MEDIA[row.media!]!;
  const video = media.kind === "video" ? fixtures.get(media.fixture!) : undefined;
  const isGif = row.format === "gif";
  const d1 = firstClipDuration(row, video);
  const total = d1 + (row.clips === "2" ? SECOND_CLIP.duration : 0);
  const size = expectedSize(row, video);
  const fps = expectedFps(row, video);
  const tolerance = isGif ? 35 : 25;

  const frame_checks: NonNullable<TestCaseInput["expected"]["frame_checks"]> = [];
  for (const region of ["center", "top"] as const) {
    const color = expectedRegionColor(row, fixtures, region, size);
    if (color) frame_checks.push({ time: round3(d1 / 2), region, color, tolerance });
  }
  if (row.clips === "2")
    frame_checks.push({
      time: round3(d1 + SECOND_CLIP.duration / 2),
      region: "center",
      color: SECOND_CLIP.color,
      tolerance,
    });

  return {
    exit_code: 0,
    duration_seconds: round3(total),
    tolerance_seconds: 0.15,
    ...size,
    fps: isGif && !Number.isInteger(100 / fps) ? undefined : fps,
    frame_checks,
    audio: expectedAudio(row, fixtures, video, d1, total),
  };
}

export function buildCase(row: Row, index: number, fixtures: Fixtures): TestCase {
  return TestCase.parse({
    test_id: ctTestId(index),
    title: rowTitle(row),
    input: buildInput(row),
    expected: buildExpected(row, fixtures),
  });
}
