import { TILE_PX } from "@xom/protocol/enums";

export const PROXIMITY_ON_TILES = 3;
export const PROXIMITY_OFF_TILES = 3.6;
export const PROXIMITY_MIN_VOLUME = 0.15;
export const PROXIMITY_MAX_VIDEO_STREAMS = 12;
export const MEDIA_RENEW_BEFORE_MS = 5 * 60_000;
export const MEDIA_RENEW_MIN_INTERVAL_MS = 10_000;

export interface PixelPoint {
  x: number;
  y: number;
}

export interface ProximityCandidate {
  userId: string;
  distanceTiles: number;
  wasInRange: boolean;
}

export interface ProximityDecision {
  userId: string;
  inRange: boolean;
  audio: boolean;
  video: boolean;
  volume: number;
}

export function tileDistance(a: PixelPoint, b: PixelPoint, tilePx: number = TILE_PX): number {
  return Math.hypot(a.x - b.x, a.y - b.y) / tilePx;
}

export function nextInRange(wasInRange: boolean, distanceTiles: number): boolean {
  if (distanceTiles < PROXIMITY_ON_TILES) return true;
  if (distanceTiles > PROXIMITY_OFF_TILES) return false;
  return wasInRange;
}

export function proximityVolume(distanceTiles: number): number {
  const k = Math.min(1, Math.max(0, distanceTiles / PROXIMITY_OFF_TILES));
  return 1 - (1 - PROXIMITY_MIN_VOLUME) * k;
}

export function planProximity(
  candidates: readonly ProximityCandidate[],
  maxVideo: number = PROXIMITY_MAX_VIDEO_STREAMS,
): ProximityDecision[] {
  const inRange = candidates.map((c) => ({
    userId: c.userId,
    distanceTiles: c.distanceTiles,
    on: nextInRange(c.wasInRange, c.distanceTiles),
  }));
  const nearest = inRange
    .filter((c) => c.on)
    .sort((a, b) => a.distanceTiles - b.distanceTiles || (a.userId < b.userId ? -1 : 1))
    .slice(0, maxVideo)
    .map((c) => c.userId);
  const withVideo = new Set(nearest);
  return inRange.map((c) => ({
    userId: c.userId,
    inRange: c.on,
    audio: c.on,
    video: withVideo.has(c.userId),
    volume: c.on ? proximityVolume(c.distanceTiles) : 0,
  }));
}

export function shouldRenewMediaToken(expiresAtMs: number, nowMs: number): boolean {
  return expiresAtMs - nowMs <= MEDIA_RENEW_BEFORE_MS;
}

export function canSendMediaRenew(lastSentAtMs: number | null, nowMs: number): boolean {
  return lastSentAtMs === null || nowMs - lastSentAtMs >= MEDIA_RENEW_MIN_INTERVAL_MS;
}

export const MEDIA_LINGER_MS = 30_000;
export const MEDIA_IDLE_MS = 10 * 60_000;
export const MEDIA_HIDDEN_IDLE_MS = 2 * 60_000;

export interface MediaPeer {
  distanceTiles: number;
  publishing: boolean;
}

export function spaceRoomLive(
  peers: readonly MediaPeer[],
  selfPublishing: boolean,
  wasLive: boolean,
): boolean {
  return peers.some((p) => (selfPublishing || p.publishing) && nextInRange(wasLive, p.distanceTiles));
}

export function zoneHasCompany(othersInZone: number, recording: boolean): boolean {
  return othersInZone > 0 || recording;
}

export interface ZoneRoomInput {
  othersInZone: number;
  othersPublishing: number;
  recording: boolean;
  selfPublishing: boolean;
}

export function zoneRoomLive({
  othersInZone,
  othersPublishing,
  recording,
  selfPublishing,
}: ZoneRoomInput): boolean {
  return zoneHasCompany(othersInZone, recording) && (selfPublishing || othersPublishing > 0);
}

export interface MediaIdleInput {
  sinceActivityMs: number;
  pageVisible: boolean;
  exempt: boolean;
}

export function isMediaIdle({ sinceActivityMs, pageVisible, exempt }: MediaIdleInput): boolean {
  if (exempt) return false;
  return sinceActivityMs >= (pageVisible ? MEDIA_IDLE_MS : MEDIA_HIDDEN_IDLE_MS);
}

export function keepMediaRoom(live: boolean, lastLiveAtMs: number | null, nowMs: number): boolean {
  if (live) return true;
  return lastLiveAtMs !== null && nowMs - lastLiveAtMs < MEDIA_LINGER_MS;
}
