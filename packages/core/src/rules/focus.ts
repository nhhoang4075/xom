/**
 * Phiên tập trung, hỏi thăm, nhịp (25/5, 50/10), vườn. Nguồn: spec/02-domain.md §4.1–4.2.
 * Server (world) giữ đồng hồ; các hàm ở đây chỉ nhận mốc thời gian và trả trạng thái mới.
 */
import type { FOCUS_END_REASONS, RHYTHM_PHASES, RHYTHMS } from "@xom/protocol/enums";
import { HOUR_MS, MINUTE_MS, splitByDay } from "./time.ts";

/** Nhịp tập trung: `free` (tự do), `25_5` (25 phút làm, 5 nghỉ), `50_10` (50 làm, 10 nghỉ). Lấy từ `RHYTHMS` của protocol. */
export type Rhythm = (typeof RHYTHMS)[number];
/** Pha của nhịp: `work` (làm) hoặc `break` (nghỉ). */
export type RhythmPhase = (typeof RHYTHM_PHASES)[number];
/**
 * Lý do phiên tập trung kết thúc:
 * - `stopped`: người dùng tự dừng (hoặc quá 12 giờ)
 * - `check_missed`: không trả lời hỏi thăm
 * - `disconnected`: mất kết nối quá lâu
 * - `replaced`: bị phiên mới thay
 */
export type FocusEndReason = (typeof FOCUS_END_REASONS)[number];

/** Hỏi thăm (FocusCheck) sau mỗi 60 phút (ms) kể từ lần xác nhận gần nhất (đã chốt). */
export const FOCUS_CHECK_INTERVAL_MS = 60 * MINUTE_MS;
/** Không trả lời hỏi thăm trong 10 phút (ms) thì phiên kết thúc (đã chốt). */
export const FOCUS_CHECK_TIMEOUT_MS = 10 * MINUTE_MS;
/** Mất kết nối quá 2 phút (ms) thì phiên kết thúc ở lúc mất kết nối (đề xuất). */
export const FOCUS_DISCONNECT_GRACE_MS = 2 * MINUTE_MS;
/** Một phiên dài tối đa 12 giờ (ms), quá thì tự dừng (đề xuất). */
export const FOCUS_MAX_MS = 12 * HOUR_MS;
/** Phiên có ≥ 25 phút được tính thì trồng xong một cây trong vườn (đã chốt). */
export const TREE_MIN_MINUTES = 25;

/** Độ dài pha làm (`workMs`) và pha nghỉ (`breakMs`), tính bằng ms, của từng nhịp có chu kỳ. Nhịp `free` không có. */
export const RHYTHM_SPECS: Record<Exclude<Rhythm, "free">, { workMs: number; breakMs: number }> = {
  "25_5": { workMs: 25 * MINUTE_MS, breakMs: 5 * MINUTE_MS },
  "50_10": { workMs: 50 * MINUTE_MS, breakMs: 10 * MINUTE_MS },
};

// ---------------------------------------------------------------- nhịp

/** Pha hiện tại của một nhịp tại một thời điểm, do {@link rhythmPhaseAt} trả về. */
export interface PhaseInfo {
  /** Đang làm hay đang nghỉ. */
  phase: RhythmPhase;
  /** Chu kỳ thứ mấy, bắt đầu từ 0. */
  cycle: number;
  /** Lúc pha hiện tại kết thúc, epoch ms (vô cực với nhịp `free`). */
  phaseEndsAt: number;
}

/** Pha của nhịp tại thời điểm `t` (epoch ms). `anchor` = mốc bắt đầu nhịp (server giữ). Nhịp `free` luôn là work. */
export function rhythmPhaseAt(rhythm: Rhythm, anchor: number, t: number): PhaseInfo {
  if (rhythm === "free") return { phase: "work", cycle: 0, phaseEndsAt: Number.POSITIVE_INFINITY };
  const { workMs, breakMs } = RHYTHM_SPECS[rhythm];
  const cycleMs = workMs + breakMs;
  const elapsed = Math.max(0, t - anchor);
  const cycle = Math.floor(elapsed / cycleMs);
  const inCycle = elapsed - cycle * cycleMs;
  const cycleStart = anchor + cycle * cycleMs;
  return inCycle < workMs
    ? { phase: "work", cycle, phaseEndsAt: cycleStart + workMs }
    : { phase: "break", cycle, phaseEndsAt: cycleStart + cycleMs };
}

/** Tổng thời gian ở pha work trong [from, to) (ms). Giờ nghỉ của nhịp không được tính thưởng (đề xuất). */
export function workMsBetween(rhythm: Rhythm, anchor: number, from: number, to: number): number {
  if (to <= from) return 0;
  if (rhythm === "free") return to - from;
  const { workMs, breakMs } = RHYTHM_SPECS[rhythm];
  const cycleMs = workMs + breakMs;
  const workUntil = (t: number): number => {
    const e = Math.max(0, t - anchor);
    const c = Math.floor(e / cycleMs);
    return c * workMs + Math.min(workMs, e - c * cycleMs);
  };
  return workUntil(to) - workUntil(from);
}

/**
 * Số phút được tính theo từng ngày trong [from, to) theo múi giờ IANA `tz` (múi giờ hiệu lực của user), để áp
 * {@link focusReward} cho từng ngày khi phiên qua nửa đêm. `day` là `dayIndex` (rules/time.ts) theo `tz`.
 */
export function focusMinutesByDay(input: {
  rhythm: Rhythm;
  anchor: number;
  from: number;
  to: number;
  tz: string;
}): { day: number; minutes: number }[] {
  return splitByDay(input.from, input.to, input.tz).map((s) => ({
    day: s.day,
    minutes: Math.floor(workMsBetween(input.rhythm, input.anchor, s.from, s.to) / MINUTE_MS),
  }));
}

// ---------------------------------------------------------------- máy trạng thái phiên

/**
 * Máy trạng thái của một phiên tập trung (FocusSession):
 * - `active`: đang tập trung
 * - `checking`: đã gửi hỏi thăm, chờ trả lời (`checkSentAt`)
 * - `disconnected`: mất kết nối, đang chờ nối lại
 * - `ended`: đã kết thúc, kèm `endedAt` và `endReason`
 * Mọi mốc là epoch ms theo giờ server.
 */
export type FocusState =
  | { status: "active"; startedAt: number; lastConfirmedAt: number }
  | { status: "checking"; startedAt: number; lastConfirmedAt: number; checkSentAt: number }
  | {
      status: "disconnected";
      startedAt: number;
      lastConfirmedAt: number;
      disconnectedAt: number;
      checkSentAt: number | null;
    }
  | { status: "ended"; startedAt: number; endedAt: number; endReason: FocusEndReason };

/**
 * Sự kiện đưa vào {@link focusApply}, `t` là epoch ms:
 * - `answer`: người dùng xác nhận "vẫn đang tập trung"
 * - `stop`: bấm dừng
 * - `disconnect` / `reconnect`: mất / có lại kết nối
 * - `replaced`: phiên mới thay phiên này
 */
export type FocusEvent =
  | { type: "answer"; t: number }
  | { type: "stop"; t: number }
  | { type: "disconnect"; t: number }
  | { type: "reconnect"; t: number }
  | { type: "replaced"; t: number };

/** Tạo trạng thái phiên mới `active` bắt đầu lúc `t` (epoch ms). */
export function startFocus(t: number): FocusState {
  return { status: "active", startedAt: t, lastConfirmedAt: t };
}

/** Mốc hẹn giờ kế tiếp (epoch ms) world cần đánh thức để gọi {@link focusAdvance}; `null` nếu phiên đã kết thúc. */
export function focusNextDeadline(s: FocusState): number | null {
  switch (s.status) {
    case "active":
      return Math.min(s.lastConfirmedAt + FOCUS_CHECK_INTERVAL_MS, s.startedAt + FOCUS_MAX_MS);
    case "checking":
      return Math.min(s.checkSentAt + FOCUS_CHECK_TIMEOUT_MS, s.startedAt + FOCUS_MAX_MS);
    case "disconnected":
      return s.disconnectedAt + FOCUS_DISCONNECT_GRACE_MS;
    case "ended":
      return null;
  }
}

/** Đưa trạng thái tới thời điểm `now`: gửi hỏi thăm, hết hạn hỏi thăm, hết thời gian chờ kết nối, quá 12 giờ. */
export function focusAdvance(s: FocusState, now: number): FocusState {
  let cur = s;
  for (let i = 0; i < 4; i++) {
    const next = advanceOnce(cur, now);
    if (next === cur) return cur;
    cur = next;
  }
  return cur;
}

function advanceOnce(s: FocusState, now: number): FocusState {
  if (s.status === "ended") return s;
  const maxAt = s.startedAt + FOCUS_MAX_MS;
  if (s.status === "disconnected") {
    if (now >= s.disconnectedAt + FOCUS_DISCONNECT_GRACE_MS) {
      const end = s.checkSentAt !== null ? Math.min(s.disconnectedAt, s.lastConfirmedAt) : s.disconnectedAt;
      return {
        status: "ended",
        startedAt: s.startedAt,
        endedAt: Math.min(end, maxAt),
        endReason: "disconnected",
      };
    }
    return s;
  }
  if (s.status === "active") {
    if (now >= maxAt && maxAt <= s.lastConfirmedAt + FOCUS_CHECK_INTERVAL_MS)
      return { status: "ended", startedAt: s.startedAt, endedAt: maxAt, endReason: "stopped" };
    const due = s.lastConfirmedAt + FOCUS_CHECK_INTERVAL_MS;
    if (now >= due)
      return {
        status: "checking",
        startedAt: s.startedAt,
        lastConfirmedAt: s.lastConfirmedAt,
        checkSentAt: due,
      };
    return s;
  }
  // checking
  if (now >= s.checkSentAt + FOCUS_CHECK_TIMEOUT_MS)
    return { status: "ended", startedAt: s.startedAt, endedAt: s.lastConfirmedAt, endReason: "check_missed" };
  return s;
}

/** Áp một {@link FocusEvent} vào trạng thái phiên và trả trạng thái mới (đã tự đưa tới `e.t` bằng {@link focusAdvance}). Phiên đã `ended` thì giữ nguyên. */
export function focusApply(state: FocusState, e: FocusEvent): FocusState {
  const s = focusAdvance(state, e.t);
  if (s.status === "ended") return s;
  switch (e.type) {
    case "answer":
      if (s.status !== "disconnected" && e.t >= s.startedAt + FOCUS_MAX_MS)
        return {
          status: "ended",
          startedAt: s.startedAt,
          endedAt: s.startedAt + FOCUS_MAX_MS,
          endReason: "stopped",
        };
      if (s.status === "checking") return { status: "active", startedAt: s.startedAt, lastConfirmedAt: e.t };
      if (s.status === "active") return { ...s, lastConfirmedAt: e.t };
      return s;
    case "stop":
      // Bấm dừng là một lần xác nhận đang có mặt: tính tới lúc dừng.
      return {
        status: "ended",
        startedAt: s.startedAt,
        endedAt: s.status === "disconnected" ? s.disconnectedAt : e.t,
        endReason: "stopped",
      };
    case "replaced":
      return {
        status: "ended",
        startedAt: s.startedAt,
        endedAt: s.status === "disconnected" ? s.disconnectedAt : e.t,
        endReason: "replaced",
      };
    case "disconnect":
      if (s.status === "disconnected") return s;
      return {
        status: "disconnected",
        startedAt: s.startedAt,
        lastConfirmedAt: s.lastConfirmedAt,
        disconnectedAt: e.t,
        checkSentAt: s.status === "checking" ? s.checkSentAt : null,
      };
    case "reconnect":
      if (s.status !== "disconnected") return s;
      return s.checkSentAt !== null
        ? {
            status: "checking",
            startedAt: s.startedAt,
            lastConfirmedAt: s.lastConfirmedAt,
            checkSentAt: s.checkSentAt,
          }
        : { status: "active", startedAt: s.startedAt, lastConfirmedAt: s.lastConfirmedAt };
  }
}

/** Kết quả cây của phiên trong vườn: `grown` (mọc), `wilted` (héo) hoặc `null` (không có cây). Đã chốt: không héo khi rời tab; héo khi tự dừng sớm hoặc lỡ hỏi thăm. */
export function treeOutcome(endReason: FocusEndReason, creditedMinutes: number): "grown" | "wilted" | null {
  if (endReason === "check_missed") return "wilted";
  if (creditedMinutes >= TREE_MIN_MINUTES) return "grown";
  if (endReason === "stopped") return "wilted";
  return null; // mất kết nối, bị thay: bỏ cây, không phạt
}

// ---------------------------------------------------------------- nhịp chung

/** Nhịp chung (ZoneRhythm) tự dừng sau 8 giờ (ms), hoặc khi không còn ai nhập nhịp trong zone (đề xuất). */
export const ZONE_RHYTHM_MAX_MS = 8 * HOUR_MS;

/** Nhịp chung của zone có nên dừng không: hết người nhập nhịp hoặc chạy quá {@link ZONE_RHYTHM_MAX_MS}. */
export function zoneRhythmShouldStop(input: {
  startedAt: number;
  now: number;
  participantsInZone: number;
}): boolean {
  return input.participantsInZone === 0 || input.now - input.startedAt >= ZONE_RHYTHM_MAX_MS;
}
