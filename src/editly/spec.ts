import { extname, isAbsolute, join, relative, sep } from "node:path";
import JSON5 from "json5";
import { config } from "../config.js";
import type { Clip, Layer, TestCase } from "../schemas.js";
import { writeText } from "../util.js";

type EditlyLayer = Record<string, unknown> & { type: string };

interface EditlySpec {
  outPath: string;
  width?: number;
  height?: number;
  fps?: number;
  defaults: { transition: null };
  clips: { duration?: number; layers: EditlyLayer[] }[];
  audioFilePath?: string;
  keepSourceAudio?: boolean;
  outputVolume?: number;
}

interface BuildOptions {
  fixturesDir?: string;
}

const SUBDIRS: Record<string, string> = {
  ".mp4": "videos",
  ".png": "images",
  ".wav": "audio",
};

export function resolveFixture(name: string, fixturesDir = config.fixturesDir): string {
  const subdir = SUBDIRS[extname(name).toLowerCase()];
  return subdir ? join(fixturesDir, subdir, name) : join(fixturesDir, name);
}

export function portablePath(path: string): string {
  const rel = relative(config.root, path);
  return rel.startsWith("..") || isAbsolute(rel) ? path : rel.split(sep).join("/");
}

function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

function buildLayer(layer: Layer, fixture: (name: string) => string): EditlyLayer {
  switch (layer.type) {
    case "fill-color":
      return { type: "fill-color", color: layer.color };
    case "video":
      return compact({
        type: "video",
        path: fixture(layer.fixture),
        cutFrom: layer.cutFrom,
        resizeMode: layer.resizeMode,
      });
    case "image":
      return compact({
        type: "image",
        path: fixture(layer.fixture),
        resizeMode: layer.resizeMode,
        zoomDirection: layer.zoomDirection,
      });
    case "image-overlay":
      return compact({
        type: "image-overlay",
        path: fixture(layer.fixture),
        position: layer.position,
        width: layer.width,
      });
  }
}

function buildClip(clip: Clip, fixture: (name: string) => string): EditlySpec["clips"][number] {
  return compact({
    duration: clip.duration,
    layers: clip.layers.map((l) => buildLayer(l, fixture)),
  });
}

export function buildSpec(tc: TestCase, outPath: string, opts: BuildOptions = {}): EditlySpec {
  const fixturesDir = opts.fixturesDir ?? config.fixturesDir;
  const fixture = (name: string) => portablePath(resolveFixture(name, fixturesDir));
  const { input } = tc;

  return compact({
    outPath,
    width: input.width,
    height: input.height,
    fps: input.fps,
    defaults: { transition: null },
    clips: input.clips.map((c) => buildClip(c, fixture)),
    audioFilePath: input.audioFile ? fixture(input.audioFile) : undefined,
    keepSourceAudio: input.keepSourceAudio,
    outputVolume: input.outputVolume,
  });
}

export function outputExtension(tc: TestCase): string {
  return tc.input.outFormat === "gif" ? "gif" : "mp4";
}

export function serializeSpec(spec: EditlySpec): string {
  return `${JSON5.stringify(spec, null, 2)}\n`;
}

export async function writeSpec(
  tc: TestCase,
  specsDir: string,
  outDir: string,
  opts?: BuildOptions,
) {
  const outPath = join(outDir, `${tc.test_id}.${outputExtension(tc)}`);
  const spec = buildSpec(tc, outPath, opts);
  const specPath = join(specsDir, `${tc.test_id}.json5`);
  await writeText(specPath, serializeSpec(spec));
  return { spec, specPath };
}
