import { CHAT } from "@xom/core/rules/limits";
import type { ZoomLevel } from "#src/camera/zoom.ts";
import type { MapDisplaySettings } from "#src/scene-input.ts";

export const BUBBLE_LIFETIME_MS = CHAT.bubbleMs;
export const NEAR_BUBBLE_LINES = 3;
export const MID_BUBBLE_LINES = 1;
export const NEAR_BUBBLE_CHARS = 120;
export const MID_BUBBLE_CHARS = 28;
export const HIDDEN_LABEL_TTL_MS = 10_000;

export interface BubbleSource {
  text: string;
  at: number;
}

export interface NameRelation {
  isSelf: boolean;
  sameZone: boolean;
  hovered: boolean;
}

export function nameVisible(level: ZoomLevel, relation: NameRelation, display: MapDisplaySettings): boolean {
  if (level === "near") return true;
  if (level === "mid") return display.showNamesAtMidZoom && (relation.isSelf || relation.sameZone);
  return relation.hovered;
}

export function recBadgeVisible(level: ZoomLevel, recording: boolean): boolean {
  return recording && level !== "far";
}

export function bubbleAlive(bubble: BubbleSource | null, now: number): bubble is BubbleSource {
  return (
    bubble !== null && bubble.text.length > 0 && now >= bubble.at && now - bubble.at < BUBBLE_LIFETIME_MS
  );
}

export function bubbleVisible(
  level: ZoomLevel,
  bubble: BubbleSource | null,
  now: number,
  display: MapDisplaySettings,
): bubble is BubbleSource {
  return display.showChatBubbles && level !== "far" && bubbleAlive(bubble, now);
}

export function bubbleLines(level: ZoomLevel): number {
  return level === "near" ? NEAR_BUBBLE_LINES : MID_BUBBLE_LINES;
}

export function bubbleText(text: string, level: ZoomLevel): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const limit = level === "near" ? NEAR_BUBBLE_CHARS : MID_BUBBLE_CHARS;
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
}

export function labelExpired(hiddenSince: number | null, now: number): boolean {
  return hiddenSince !== null && now - hiddenSince >= HIDDEN_LABEL_TTL_MS;
}
