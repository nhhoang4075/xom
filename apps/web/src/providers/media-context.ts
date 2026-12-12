import { createContext } from "react";
import type { MediaSnapshot } from "#src/lib/media/types.ts";

export interface MediaContextValue extends MediaSnapshot {
  toggleMic: () => void;
  toggleCamera: () => void;
  retry: () => void;
  setVisibleVideoUsers: (userIds: readonly string[] | null) => void;
  clearError: (kind: "microphone" | "camera" | "speaker" | "room") => void;
}

export const MediaContext = createContext<MediaContextValue | null>(null);
