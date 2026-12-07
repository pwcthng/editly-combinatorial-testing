import type { Row } from "./model.js";

const isVideo = (r: Row) => r.media!.startsWith("video");
const hasMusic = (r: Row) => r.audio!.includes("music");
const letterboxed = (r: Row) =>
  r.size === "360x360" || (r.size === "320x240" && r.media !== "video_red");

export const TRIGGERS: Record<string, (row: Row) => boolean> = {
  "mut-01": (r) => isVideo(r) && r.cutFrom !== "0" && r.duration === "auto",
  "mut-02": (r) => r.fps === "auto" && r.media === "video_blue30" && r.format === "mp4",
  "mut-03": (r) => isVideo(r) && r.resizeMode === "contain" && letterboxed(r),
  "mut-04": (r) => r.overlay !== "none" && r.media !== "video_blue30",
  "mut-05": (r) => r.outputVolume === "0" && hasMusic(r),
  "mut-06": (r) => r.clips === "2",
  "mut-07": (r) => r.format === "gif" && r.fps === "auto" && isVideo(r),
  "bug-01": (r) =>
    isVideo(r) && r.duration === "1.5" && r.cutFrom === "0" && r.audio!.includes("source"),
};

export function triggerHits(mutant: string, rows: Row[]): number {
  const trigger = TRIGGERS[mutant];
  return trigger ? rows.filter(trigger).length : 0;
}
