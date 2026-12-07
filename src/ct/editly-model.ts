import type { Constraint, Model, Row } from "./model.js";

const rule = (description: string, params: string[], holds: (row: Row) => boolean): Constraint => ({
  description,
  params,
  holds,
});

export const VIDEOS_WITH_AUDIO = ["video_red", "video_blue30"];

export const editlyModel: Model = {
  name: "editly",
  parameters: [
    {
      name: "media",
      values: ["video_red", "video_blue30", "video_wide", "image_red", "image_wide", "fill"],
      description: "main layer of the first clip",
    },
    {
      name: "size",
      values: ["auto", "w320", "320x240", "360x360"],
      description: "output width/height",
    },
    { name: "fps", values: ["auto", "15", "30"], description: "output frame rate" },
    {
      name: "resizeMode",
      values: ["auto", "contain", "cover", "stretch"],
      description: "resizeMode of the main layer",
    },
    { name: "duration", values: ["auto", "1.5"], description: "duration of the first clip" },
    { name: "cutFrom", values: ["0", "0.5"], description: "cutFrom of a video layer" },
    { name: "clips", values: ["1", "2"], description: "number of clips" },
    {
      name: "overlay",
      values: ["none", "image"],
      description: "image-overlay drawn over the main layer",
    },
    {
      name: "audio",
      values: ["none", "source", "music", "source+music"],
      description: "keepSourceAudio and/or background audioFilePath",
    },
    { name: "outputVolume", values: ["auto", "0", "0.5"], description: "outputVolume" },
    { name: "format", values: ["mp4", "gif"], description: "output container" },
  ],
  constraints: [
    rule(
      "cutFrom only applies to video layers",
      ["media", "cutFrom"],
      (r) => r.cutFrom === "0" || r.media!.startsWith("video"),
    ),
    rule(
      "fill-color layers have no resizeMode",
      ["media", "resizeMode"],
      (r) => r.media !== "fill" || r.resizeMode === "auto",
    ),
    rule(
      "GIF output has no audio",
      ["format", "audio"],
      (r) => r.format !== "gif" || r.audio === "none",
    ),
    rule(
      "outputVolume needs an audio source",
      ["audio", "outputVolume"],
      (r) => r.audio !== "none" || r.outputVolume === "auto",
    ),
    rule(
      "source audio needs a video with an audio stream",
      ["media", "audio"],
      (r) => !r.audio!.includes("source") || VIDEOS_WITH_AUDIO.includes(r.media!),
    ),
  ],
};
