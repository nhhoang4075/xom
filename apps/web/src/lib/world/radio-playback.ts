export function radioGain(inZone: boolean, source: number, master: number, radio: number): number {
  return inZone ? (source / 100) * (master / 100) * (radio / 100) : 0;
}

export function radioOffset(serverNow: number, startedAt: number, duration: number): number {
  return (Math.max(0, serverNow - startedAt) / 1000) % duration;
}

export function radioPosition(
  serverNow: number,
  startedAt: number,
  durations: readonly number[],
): { index: number; time: number } | null {
  const total = durations.reduce((sum, duration) => sum + Math.max(0, duration), 0);
  if (total <= 0) return null;
  let time = radioOffset(serverNow, startedAt, total);
  for (const [index, duration] of durations.entries()) {
    if (duration <= 0) continue;
    if (time < duration) return { index, time };
    time -= duration;
  }
  return { index: durations.length - 1, time: 0 };
}

export function radioDrift(current: number, target: number, duration: number): number {
  const gap = Math.abs((current % duration) - target);
  return Math.min(gap, duration - gap);
}

export function pauseWithoutRadioPlaylist(
  player: Pick<HTMLAudioElement, "pause">,
  revision: string | undefined,
  hasPlaylist: boolean,
): boolean {
  if (revision === undefined || hasPlaylist) return false;
  player.pause();
  return true;
}

export function retryRadioPlaylist(
  refresh: () => Promise<boolean>,
  delays: readonly number[] = [250, 500, 1000, 2000, 4000],
): () => void {
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next = 0;
  const attempt = async () => {
    if (!active) return;
    const ready = await refresh();
    const delay = delays[next++];
    if (active && !ready && delay !== undefined) timer = setTimeout(() => void attempt(), delay);
  };
  void attempt();
  return () => {
    active = false;
    if (timer !== undefined) clearTimeout(timer);
  };
}
