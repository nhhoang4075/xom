import type { RadioControl } from "@xom/protocol";
import { type RadioState, radioState } from "#src/sim/coffee-radio.ts";

export interface TimedRadioTrack {
  key: string;
  durationMs: number;
}

export function reanchorRadioPlaylist(
  prior: readonly TimedRadioTrack[],
  next: readonly TimedRadioTrack[],
  startedAt: number | null,
  now: number,
  repeatIndex?: number,
): number | null {
  if (startedAt === null) return null;
  if (
    !prior.length ||
    !next.length ||
    [...prior, ...next].some((track) => !Number.isSafeInteger(track.durationMs) || track.durationMs <= 0)
  )
    return now;

  const positionBefore = radioPlayhead(prior, startedAt, now, repeatIndex);
  if (!positionBefore) return now;
  const { index } = positionBefore;
  let offset = positionBefore.offsetMs;
  const current = prior[index];
  if (!current) return now;
  const target = new Map(next.map((track, i) => [track.key, i]));
  let destination = target.get(current.key);
  if (destination === undefined) {
    offset = 0;
    for (let step = 1; step < prior.length; step++) {
      const following = prior[(index + step) % prior.length];
      if (!following) break;
      destination = target.get(following.key);
      if (destination !== undefined) break;
    }
  }
  const limit = destination ?? 0;
  const prefix = next.slice(0, limit).reduce((sum, track) => sum + track.durationMs, 0);
  const duration = next[limit]?.durationMs ?? 1;
  const position = prefix + Math.min(offset, duration - 1);
  return now - position;
}

export function radioPlayhead(
  tracks: readonly TimedRadioTrack[],
  startedAt: number,
  now: number,
  repeatIndex?: number,
) {
  const total = tracks.reduce((sum, track) => sum + track.durationMs, 0);
  if (total <= 0) return null;
  const elapsed = Math.max(0, now - startedAt);
  let prefix = 0;
  for (const [index, track] of tracks.entries()) {
    if (repeatIndex === index || (repeatIndex === undefined && elapsed % total < prefix + track.durationMs)) {
      const offsetMs =
        repeatIndex === undefined
          ? (elapsed % total) - prefix
          : Math.max(0, elapsed - prefix) % track.durationMs;
      return { index, prefix, offsetMs, track };
    }
    prefix += track.durationMs;
  }
  return null;
}

export function anchorRadio(
  state: RadioState,
  tracks: readonly TimedRadioTrack[],
  now: number,
  startedAt: number | null,
): RadioState {
  const { repeatIndex: _index, endsAt: _end, ...base } = state;
  if (startedAt === null) return radioState(false, now, base);
  const playing = { ...base, playing: true, startedAt };
  if (state.repeatMode === "one") {
    const position = radioPlayhead(tracks, startedAt, now);
    return { ...playing, repeatIndex: position?.index ?? 0 };
  }
  if (state.repeatMode === "off") {
    const endsAt = startedAt + tracks.reduce((sum, t) => sum + t.durationMs, 0);
    if (endsAt <= now) return radioState(false, now, base);
    return { ...playing, endsAt };
  }
  return playing;
}

export function controlRadio(
  state: RadioState,
  tracks: readonly TimedRadioTrack[],
  now: number,
  control: RadioControl,
): RadioState | undefined {
  if (control.action === "select") {
    const index = tracks.findIndex((track) => track.key === control.trackId);
    if (index < 0) return;
    if (
      state.playing &&
      state.startedAt !== null &&
      (state.endsAt === undefined || now < state.endsAt) &&
      radioPlayhead(tracks, state.startedAt, now, state.repeatIndex)?.index === index
    )
      return state;
    const prefix = tracks.slice(0, index).reduce((sum, track) => sum + track.durationMs, 0);
    return anchorRadio(state, tracks, now, now - prefix);
  }
  if (!state.playing || state.startedAt === null) {
    return control.action === "repeat" ? { ...state, repeatMode: control.mode } : undefined;
  }
  if (state.endsAt !== undefined && state.endsAt <= now) return;
  const pos = radioPlayhead(tracks, state.startedAt, now, state.repeatIndex);
  if (!pos) return;
  if (control.action === "repeat") {
    return anchorRadio({ ...state, repeatMode: control.mode }, tracks, now, now - pos.prefix - pos.offsetMs);
  }
  if (control.action === "seek") {
    if (control.trackId !== pos.track.key || control.offsetMs >= pos.track.durationMs) return;
    return anchorRadio(state, tracks, now, now - pos.prefix - control.offsetMs);
  }
  if (tracks.length < 2) return;
  const last = pos.index === tracks.length - 1;
  if (last && state.repeatMode === "off") return;
  return anchorRadio(state, tracks, now, last ? now : now - pos.prefix - pos.track.durationMs);
}
