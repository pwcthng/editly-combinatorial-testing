import { z } from "zod";

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const ResizeMode = z.enum(["contain", "contain-blur", "cover", "stretch"]);

const FillColorLayer = z.object({
  type: z.literal("fill-color"),
  color: HexColor,
});

const VideoLayer = z.object({
  type: z.literal("video"),
  fixture: z.string().min(1),
  cutFrom: z.number().optional(),
  resizeMode: ResizeMode.optional(),
});

const ImageLayer = z.object({
  type: z.literal("image"),
  fixture: z.string().min(1),
  resizeMode: ResizeMode.optional(),
  zoomDirection: z.enum(["in", "out", "left", "right"]).nullable().optional(),
});

const ImageOverlayLayer = z.object({
  type: z.literal("image-overlay"),
  fixture: z.string().min(1),
  position: z.enum(["center", "top", "bottom"]).optional(),
  width: z.number().positive().max(1).optional(),
});

export const Layer = z.discriminatedUnion("type", [
  FillColorLayer,
  VideoLayer,
  ImageLayer,
  ImageOverlayLayer,
]);
export type Layer = z.infer<typeof Layer>;

export const Clip = z.object({
  duration: z.number().optional(),
  layers: z.array(Layer).min(1),
});
export type Clip = z.infer<typeof Clip>;

const EditInput = z.object({
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  fps: z.number().optional(),
  outFormat: z.enum(["mp4", "gif"]).default("mp4"),
  clips: z.array(Clip).min(1),
  audioFile: z.string().optional(),
  keepSourceAudio: z.boolean().optional(),
  outputVolume: z.number().optional(),
});

const TimeRange = z.object({
  start: z.number().nonnegative(),
  end: z.number().positive(),
});

const FrameCheck = z.object({
  time: z.number().nonnegative(),
  region: z.enum(["center", "top", "bottom"]).default("center"),
  color: HexColor,
  tolerance: z.number().int().min(0).max(255).default(20),
});

const AudioExpect = z.object({
  present: z.boolean().default(true),
  frequency_hz: z.number().positive().optional(),
  frequency_tolerance_hz: z.number().positive().default(20),
  audible_ranges: z.array(TimeRange).default([]),
  silent_ranges: z.array(TimeRange).default([]),
});

export const Oracle = z.enum(["EXIT", "META", "FRAME", "AUDIO"]);
export type Oracle = z.infer<typeof Oracle>;

export const TestCase = z.object({
  test_id: z.string().regex(/^CT-[0-9]{3}$/),
  title: z.string().min(5),
  input: EditInput,
  expected: z.object({
    exit_code: z.number().int(),
    duration_seconds: z.number().positive().optional(),
    tolerance_seconds: z.number().positive().default(0.1),
    width: z.number().int().optional(),
    height: z.number().int().optional(),
    fps: z.number().optional(),
    frame_checks: z.array(FrameCheck).default([]),
    audio: AudioExpect.optional(),
  }),
});
export type TestCase = z.infer<typeof TestCase>;
export type TestCaseInput = z.input<typeof TestCase>;

export const RunResult = z.object({
  test_id: z.string(),
  exit_code: z.number().int(),
  stdout: z.string(),
  stderr: z.string(),
  duration_ms: z.number().nonnegative(),
  output_path: z.string(),
  timed_out: z.boolean(),
  spec_path: z.string(),
  editly_ref: z.string(),
  editly_commit: z.string(),
  cache_key: z.string(),
  cached: z.boolean().default(false),
});
export type RunResult = z.infer<typeof RunResult>;

export const AssertionResult = z.object({
  test_id: z.string(),
  layer: Oracle,
  name: z.string(),
  expected: z.unknown(),
  actual: z.unknown(),
  passed: z.boolean(),
  message: z.string().optional(),
});
export type AssertionResult = z.infer<typeof AssertionResult>;

const TestStatus = z.enum(["passed", "failed", "error", "skipped"]);

export const ExecTestEntry = z.object({
  test_id: z.string(),
  file: z.string(),
  title: z.string(),
  status: TestStatus,
  executable: z.boolean(),
  failure_messages: z.array(z.string()),
});
export type ExecTestEntry = z.infer<typeof ExecTestEntry>;

export const ExecSummary = z.object({
  suite: z.string(),
  editly_ref: z.string(),
  started_at: z.string(),
  finished_at: z.string(),
  tests: z.array(ExecTestEntry),
});
export type ExecSummary = z.infer<typeof ExecSummary>;

const Rate = z.number().min(0).max(1).nullable();

export const Mutant = z.object({
  id: z.string(),
  kind: z.enum(["mutant", "real"]).default("mutant"),
  editly_ref: z.string(),
  description: z.string(),
  location: z.string(),
  trigger: z.string(),
});
export type Mutant = z.infer<typeof Mutant>;

export const Mutants = z.array(Mutant);

export const SuiteMetrics = z.object({
  suite: z.string(),
  tests: z.number().int(),
  executable: z.number().int(),
  false_positive_rate: Rate,
  mutants_run: z.number().int(),
  mutants_killed: z.number().int(),
  mutation_score: Rate,
  killed: z.string(),
  real_bugs_found: z.string(),
  render_ms: z.number(),
});
export type SuiteMetrics = z.infer<typeof SuiteMetrics>;
