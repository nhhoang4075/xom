export interface TimedRadioTrack {
  key: string;
  durationMs: number;
}

export function reanchorRadioPlaylist(
  prior: readonly TimedRadioTrack[],
  next: readonly TimedRadioTrack[],
  startedAt: number | null,
  now: number,
): number | null {
  if (startedAt === null) return null;
  if (
    !prior.length ||
    !next.length ||
    [...prior, ...next].some((track) => !Number.isSafeInteger(track.durationMs) || track.durationMs <= 0)
  )
    return now;

  let offset = Math.max(0, now - startedAt) % prior.reduce((sum, track) => sum + track.durationMs, 0);
  let index = 0;
  for (const track of prior) {
    if (offset < track.durationMs) break;
    offset -= track.durationMs;
    index++;
  }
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
