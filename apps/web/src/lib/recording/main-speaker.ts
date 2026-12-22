export const MAIN_SPEAKER_HOLD_MS = 1500;
export const STRIP_SLOTS = 4;

export interface SpeakerState {
  mainId: string | null;
  candidate: { userId: string; since: number } | null;
}

export function pickMainSpeaker(
  state: SpeakerState,
  loudestFirst: readonly string[],
  now: number,
): SpeakerState {
  const loudest = loudestFirst[0];
  if (loudest === undefined || loudest === state.mainId) return { mainId: state.mainId, candidate: null };
  if (state.mainId === null) return { mainId: loudest, candidate: null };
  if (state.candidate?.userId !== loudest)
    return { mainId: state.mainId, candidate: { userId: loudest, since: now } };
  if (now - state.candidate.since >= MAIN_SPEAKER_HOLD_MS) return { mainId: loudest, candidate: null };
  return state;
}

export function stripLayout<T extends { userId: string }>(
  people: readonly T[],
  speakingIds: ReadonlySet<string>,
  slots = STRIP_SLOTS,
): { shown: T[]; hidden: number } {
  const ordered = [...people].sort(
    (a, b) => Number(speakingIds.has(b.userId)) - Number(speakingIds.has(a.userId)),
  );
  if (ordered.length <= slots) return { shown: ordered, hidden: 0 };
  return { shown: ordered.slice(0, slots - 1), hidden: ordered.length - (slots - 1) };
}
