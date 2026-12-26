import { type Rhythm, type RhythmPhase, rhythmPhaseAt } from "@xom/core/rules/focus";
import type { FocusSessionBrief, ServerMessage, UserSettings, ZoneRhythm } from "@xom/protocol";
import { focusTotalText } from "#src/lib/focus-board.ts";
import type { RhythmBreak } from "#src/lib/media/types.ts";

export const RHYTHM_LABELS: Record<Rhythm, string> = {
  free: "Tự do",
  "25_5": "25/5",
  "50_10": "50/10",
};

export interface FocusClock {
  text: string;
  label: string | null;
  phase: RhythmPhase;
  countdown: boolean;
}

export function focusClock(
  session: FocusSessionBrief,
  zoneRhythm: ZoneRhythm | null,
  now: number,
): FocusClock {
  const shared =
    session.zoneRhythmZoneId !== null && zoneRhythm !== null && zoneRhythm.zoneId === session.zoneRhythmZoneId
      ? zoneRhythm
      : null;
  const rhythm: Rhythm = shared ? shared.rhythm : session.rhythm;
  if (rhythm === "free") {
    return {
      text: formatFocusElapsed(now - session.startedAt),
      label: null,
      phase: "work",
      countdown: false,
    };
  }
  const anchor = shared ? shared.startedAt : session.startedAt;
  const info = rhythmPhaseAt(rhythm, anchor, now);
  return {
    text: formatFocusElapsed(Math.max(0, info.phaseEndsAt - now)),
    label: info.phase === "work" ? "Tập trung" : "Nghỉ",
    phase: info.phase,
    countdown: true,
  };
}

export function zoneRhythmNotice(zoneRhythm: ZoneRhythm, now: number): string {
  const info = rhythmPhaseAt(zoneRhythm.rhythm, zoneRhythm.startedAt, now);
  const minutes = Math.max(1, Math.ceil((info.phaseEndsAt - now) / 60_000));
  return info.phase === "work"
    ? `Nhịp ${RHYTHM_LABELS[zoneRhythm.rhythm]} · còn ${minutes} phút`
    : `Nghỉ · còn ${minutes} phút`;
}

export function joinsRhythmOnEntry(
  setting: UserSettings["focus"]["autoJoinZoneRhythm"],
  zoneRhythm: ZoneRhythm | null | undefined,
  userId: string | null,
): boolean {
  return (
    setting === "always" && !!zoneRhythm && userId !== null && !zoneRhythm.participantIds.includes(userId)
  );
}

export function joinedRhythmBreak(
  zoneRhythm: ZoneRhythm | null | undefined,
  userId: string | null,
  now: number,
): RhythmBreak | null {
  if (!zoneRhythm || userId === null || !zoneRhythm.participantIds.includes(userId)) return null;
  if (zoneRhythm.phase !== "break") return null;
  const info = rhythmPhaseAt(zoneRhythm.rhythm, zoneRhythm.startedAt, now);
  return info.phase === "break" ? { zoneId: zoneRhythm.zoneId, endsAt: info.phaseEndsAt } : null;
}

type WalletChange = Extract<ServerMessage, { type: "wallet:changed" }>;

export function isFocusCoinReward(change: WalletChange): boolean {
  return (
    change.reason === "focus" && change.owner === "user" && change.currency === "coin" && change.delta > 0
  );
}

export function focusRewardNotice(delta: number): string {
  return `+${delta} Xu · phiên tập trung`;
}

export interface FocusSummary {
  minutes: number;
  xu: number | null;
}

export class PendingFocusSummary {
  private pending: { minutes: number; timer: ReturnType<typeof setTimeout> } | null = null;

  start(minutes: number, delay: number, show: (summary: FocusSummary) => void): void {
    this.cancel();
    const timer = setTimeout(() => {
      if (this.pending?.timer !== timer) return;
      this.pending = null;
      show({ minutes, xu: null });
    }, delay);
    this.pending = { minutes, timer };
  }

  take(): number | null {
    const minutes = this.pending?.minutes ?? null;
    this.cancel();
    return minutes;
  }

  cancel(): void {
    if (this.pending) clearTimeout(this.pending.timer);
    this.pending = null;
  }
}

export function formatFocusElapsed(elapsedMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const twoDigits = (value: number) => value.toString().padStart(2, "0");

  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}`
    : `${twoDigits(totalMinutes)}:${twoDigits(seconds)}`;
}

export function focusDurationText(focusedMinutes: number): string {
  const minutes = Math.max(0, Math.floor(focusedMinutes));
  if (minutes === 0) return "chưa đầy 1 phút";
  return focusTotalText(minutes);
}
