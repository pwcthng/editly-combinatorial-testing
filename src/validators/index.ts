import type { AssertionResult, RunResult, TestCase } from "../schemas.js";
import type { MaybeAsync } from "./assert.js";
import { expectAudible, expectFrequency, expectHasAudio, expectSilent } from "./audio.js";
import { expectColor } from "./frame.js";
import { expectDecodable, expectExit, expectDuration, expectFps, expectSize } from "./media.js";

export * from "./assert.js";
export * from "./audio.js";
export * from "./frame.js";
export * from "./media.js";
export type { AssertionResult, RunResult } from "../schemas.js";

export function assertionsFor(run: RunResult, tc: TestCase): MaybeAsync<AssertionResult>[] {
  const { expected } = tc;
  const results: MaybeAsync<AssertionResult>[] = [expectExit(run, expected.exit_code)];
  if (expected.exit_code !== 0) return results;

  results.push(expectDecodable(run));
  if (expected.duration_seconds !== undefined)
    results.push(expectDuration(run, expected.duration_seconds, expected.tolerance_seconds));
  if (expected.width !== undefined && expected.height !== undefined)
    results.push(expectSize(run, expected.width, expected.height));
  if (expected.fps !== undefined) results.push(expectFps(run, expected.fps));

  for (const check of expected.frame_checks)
    results.push(
      expectColor(run, check.time, check.color, {
        region: check.region,
        tolerance: check.tolerance,
      }),
    );

  const audio = expected.audio;
  if (audio) {
    results.push(expectHasAudio(run, audio.present));
    if (audio.present) {
      if (audio.frequency_hz !== undefined)
        results.push(
          expectFrequency(
            run,
            audio.frequency_hz,
            audio.frequency_tolerance_hz,
            audio.audible_ranges[0],
          ),
        );
      for (const range of audio.audible_ranges) results.push(expectAudible(run, range));
      for (const range of audio.silent_ranges) results.push(expectSilent(run, range));
    }
  }

  return results;
}
