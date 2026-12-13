import { RADIO_AUDIBLE_PX } from "@xom/core/sim";

export function radioGain(distance: number, source: number, master: number, radio: number): number {
  return Math.max(0, 1 - distance / RADIO_AUDIBLE_PX) * (source / 100) * (master / 100) * (radio / 100);
}

export function radioOffset(serverNow: number, startedAt: number, duration: number): number {
  return (Math.max(0, serverNow - startedAt) / 1000) % duration;
}

export function radioDrift(current: number, target: number, duration: number): number {
  const gap = Math.abs((current % duration) - target);
  return Math.min(gap, duration - gap);
}

const VIDEO_ID = /^[\w-]{11}$/;

export const DEFAULT_RADIO_VIDEO_ID = "9kzE8isXlQY";

export function radioVideoId(value: string | undefined): string | null {
  return value?.trim() ? youtubeVideoId(value) : DEFAULT_RADIO_VIDEO_ID;
}

export function youtubeVideoId(value: string | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  if (VIDEO_ID.test(text)) return text;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null | undefined = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1];
  else if (host === "youtube.com" || host === "youtube-nocookie.com")
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[1];
  return id && VIDEO_ID.test(id) ? id : null;
}

export function radioErrorText(code: number | "load"): string {
  if (code === 101 || code === 150) return "Video nhạc không cho phát ngoài YouTube";
  if (code === 2 || code === 100) return "Không tìm thấy video nhạc";
  return "Không tải được nhạc";
}
