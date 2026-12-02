import type { PreviewPlugin } from "../../src/plugins/types";
import { MediaPreviewComponent } from "./MediaPreviewComponent";

export const mediaPlugin: PreviewPlugin = {
  id: "rfm.preview.media",
  name: "Native Audio & Video Player",
  description: "Supports MP3, WAV, OGG, FLAC, MP4, and WebM with native playback controls",
  version: "1.0.0",
  category: "viewer",
  defaultEnabled: true,
  extensions: [
    ".mp3",
    ".wav",
    ".ogg",
    ".flac",
    ".aac",
    ".m4a",
    ".mp4",
    ".webm",
    ".mkv",
    ".avi",
    ".mov",
    ".wmv",
    ".m4v",
  ],
  supports: (entry) => {
    const ext = (entry.extension || "").toLowerCase();
    return (
      entry.kind === "audio" ||
      entry.kind === "video" ||
      [
        "mp3",
        "wav",
        "ogg",
        "flac",
        "aac",
        "m4a",
        "mp4",
        "webm",
        "mkv",
        "avi",
        "mov",
        "wmv",
        "m4v",
      ].includes(ext)
    );
  },
  component: MediaPreviewComponent,
};

export default mediaPlugin;
