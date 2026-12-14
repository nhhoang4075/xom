import type { ZoomLevel } from "#src/camera/zoom.ts";
import { cubicBezier } from "#src/emote/cubic-bezier.ts";

export const EMOTE_LIFETIME_MS = 3000;
export const EMOTE_SCALE_IN_MS = 250;
export const EMOTE_MID_SCALE = 0.6;

const EASE_SPRING = cubicBezier(0.34, 1.56, 0.64, 1);

export interface EmoteFrame {
  visible: boolean;
  scale: number;
}

const HIDDEN: EmoteFrame = { visible: false, scale: 0 };

export function emoteFrame(elapsedMs: number, level: ZoomLevel, reducedMotion: boolean): EmoteFrame {
  if (level === "far" || elapsedMs < 0 || elapsedMs >= EMOTE_LIFETIME_MS) return HIDDEN;
  const full = level === "near" ? 1 : EMOTE_MID_SCALE;
  if (reducedMotion) return { visible: true, scale: full };
  return { visible: true, scale: full * EASE_SPRING(Math.min(1, elapsedMs / EMOTE_SCALE_IN_MS)) };
}
