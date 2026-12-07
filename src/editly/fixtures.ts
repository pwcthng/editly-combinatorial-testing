import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { config } from "../config.js";

const FixtureAudio = z
  .object({
    frequency_hz: z.number().optional(),
    mean_volume_db: z.number().optional(),
    max_volume_db: z.number().optional(),
    silent: z.boolean().optional(),
  })
  .nullable();

export const Fixture = z.object({
  name: z.string(),
  kind: z.enum(["video", "image", "audio"]),
  path: z.string(),
  duration: z.number().optional(),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  fps: z.number().optional(),
  color: z.string().optional(),
  audio: FixtureAudio.optional(),
  description: z.string(),
});

const Manifest = z.object({
  version: z.number(),
  generator: z.string(),
  notes: z.string().optional(),
  fixtures: z.array(Fixture),
});
export type Fixture = z.infer<typeof Fixture>;
export type Manifest = z.infer<typeof Manifest>;

export async function loadManifest(fixturesDir = config.fixturesDir): Promise<Manifest> {
  return Manifest.parse(JSON.parse(await readFile(join(fixturesDir, "manifest.json"), "utf8")));
}
