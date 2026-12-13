import type { MediaScreenShareMode, MediaVideoTarget } from "@xom/core/ports/media-client";
import { createContext } from "react";
import type { MediaErrorKind, MediaSnapshot } from "#src/lib/media/types.ts";

export interface MediaContextValue extends MediaSnapshot {
  toggleMic: () => void;
  toggleCamera: () => void;
  retry: () => void;
  startScreenShare: (mode?: MediaScreenShareMode) => void;
  stopScreenShare: () => void;
  attachScreenShare: (userId: string, target: MediaVideoTarget) => () => void;
  setVisibleVideoUsers: (userIds: readonly string[] | null) => void;
  clearError: (kind: MediaErrorKind) => void;
}

export const MediaContext = createContext<MediaContextValue | null>(null);
