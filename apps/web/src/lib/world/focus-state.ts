import { rhythmPhaseAt } from "@xom/core/rules";
import type { ServerMessage, ZoneRhythm } from "@xom/protocol";

type Msg<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;

export type FocusSessionView = Msg<"focus:started">["focusSession"];
export type FocusCheckView = Pick<Msg<"focus:check">, "focusSessionId" | "checkId" | "deadline">;
export type FocusEndedView = Omit<Msg<"focus:ended">, "type" | "t">;

export class FocusMirror {
  session: FocusSessionView | null = null;
  check: FocusCheckView | null = null;
  ended: FocusEndedView | null = null;

  snapshot(session: FocusSessionView | null): void {
    this.session = session;
    if (this.check && this.check.focusSessionId !== session?.focusSessionId) this.check = null;
  }

  apply(msg: ServerMessage): boolean {
    switch (msg.type) {
      case "focus:started":
        this.session = msg.focusSession;
        this.ended = null;
        if (this.check && this.check.focusSessionId !== msg.focusSession.focusSessionId) this.check = null;
        return true;
      case "focus:check":
        if (this.session && this.session.focusSessionId !== msg.focusSessionId) return false;
        if (this.check?.checkId === msg.checkId) return false;
        this.check = { focusSessionId: msg.focusSessionId, checkId: msg.checkId, deadline: msg.deadline };
        return true;
      case "focus:ended": {
        const { type: _type, t: _t, ...ended } = msg;
        if (this.session?.focusSessionId === msg.focusSessionId) this.session = null;
        if (this.check?.focusSessionId === msg.focusSessionId) this.check = null;
        this.ended = msg.reason === "replaced" ? null : ended;
        return true;
      }
      default:
        return false;
    }
  }

  answerCheck(): FocusCheckView | null {
    const check = this.check;
    this.check = null;
    return check;
  }

  pendingCheck(serverNow: number): FocusCheckView | null {
    return this.check && this.check.deadline > serverNow ? this.check : null;
  }

  dismissSummary(): void {
    this.ended = null;
  }
}

export type FocusChip =
  | { phase: "work"; text: string; countsDown: boolean }
  | { phase: "break"; text: string; countsDown: true };

export function focusChip(
  session: FocusSessionView,
  zoneRhythm: ZoneRhythm | null,
  serverNow: number,
): FocusChip {
  if (session.rhythm === "free")
    return { phase: "work", text: clock(serverNow - session.startedAt), countsDown: false };
  const anchor =
    zoneRhythm && zoneRhythm.zoneId === session.zoneRhythmZoneId ? zoneRhythm.startedAt : session.startedAt;
  const info = rhythmPhaseAt(session.rhythm, anchor, serverNow);
  if (info.phase === "break")
    return {
      phase: "break",
      text: session.rhythm === "25_5" ? "Nghỉ 5 phút" : "Nghỉ 10 phút",
      countsDown: true,
    };
  return { phase: "work", text: clock(info.phaseEndsAt - serverNow), countsDown: true };
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function focusDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

export function focusSummary(ended: FocusEndedView): string {
  const length = focusDuration(ended.focusedMinutes);
  if (ended.reason === "check_missed")
    return `Phiên tập trung đã dừng vì không có xác nhận · ${length}, tính đến lần xác nhận gần nhất`;
  if (ended.reason === "disconnected") return `Phiên tập trung đã dừng vì mất kết nối · ${length}`;
  return `Phiên tập trung · ${length}`;
}

export function isFocusCheckKey(e: {
  code: string;
  repeat?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}): boolean {
  return (
    (e.code === "Enter" || e.code === "NumpadEnter") &&
    !e.repeat &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey
  );
}

export function focusStartError(code: string): string {
  if (code === "focus_active") return "Bạn đang trong một phiên tập trung rồi";
  if (code === "rate_limited") return "Bạn thao tác hơi nhanh, thử lại sau ít giây nhé";
  return "Chưa bắt đầu được phiên tập trung, thử lại nhé";
}
