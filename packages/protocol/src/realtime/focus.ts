/** Phiên tập trung, hỏi thăm, nhịp chung của zone. Xem spec/04-realtime.md §10. */
import { z } from "zod";
import { FOCUS_END_REASONS } from "#src/enums.ts";
import { EpochMs, Id, Rhythm, ZoneRhythm, ZoneRhythmKind } from "#src/primitives.ts";
import { ClientMsgId, defineMessage } from "./define.ts";
import { FocusSessionBrief } from "./world.ts";

/**
 * Bắt đầu một phiên tập trung. Mỗi user chỉ có một phiên; phiên cũ (tab khác) kết thúc với reason `replaced`.
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, trả `focus:started` và phát BusEvent `focus.started`. Tối đa 2 lần/5 giây. Spec/04 §10.
 */
export const FocusStart = defineMessage(
  "focus:start",
  {
    clientMsgId: ClientMsgId,
    rhythm: Rhythm,
    /** Nhãn tự do ("Ôn Giải tích"), chỉ người đó thấy (đề xuất). */
    label: z.string().trim().max(80).optional(),
  },
  {
    direction: "c2s",
    summary:
      "Bắt đầu phiên tập trung. Mỗi user chỉ có một phiên; phiên cũ (tab khác) kết thúc với reason replaced.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

/**
 * Dừng phiên tập trung; phần đã tập trung vẫn được tính.
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, trả `focus:ended` và phát BusEvent `focus.ended` cho worker tính thưởng.
 */
export const FocusStop = defineMessage(
  "focus:stop",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Dừng phiên tập trung. Phần đã tập trung vẫn được tính.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

/**
 * Phiên tập trung đã bắt đầu.
 * Hướng: world → client.
 * Gửi: world. Nhận: mọi tab của user đó.
 */
export const FocusStarted = defineMessage(
  "focus:started",
  { focusSession: FocusSessionBrief, t: EpochMs },
  {
    direction: "s2c",
    summary: "Phiên tập trung đã bắt đầu (gửi cho mọi tab của user).",
    audience: "user đó",
  },
);

/**
 * Hỏi thăm "Vẫn đang tập trung chứ?" khoảng 60 phút một lần.
 * Hướng: world → client.
 * Gửi: world. Nhận: user đó. Không trả lời (`focus:confirm`) trước `deadline` (10 phút) thì phiên kết thúc `check_missed`.
 */
export const FocusCheck = defineMessage(
  "focus:check",
  {
    focusSessionId: Id,
    checkId: Id,
    /** Không trả lời trước mốc này (10 phút) thì phiên kết thúc ở lần trả lời gần nhất. */
    deadline: EpochMs,
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: 'Hỏi thăm "Vẫn đang tập trung chứ?" khoảng 60 phút một lần.',
    audience: "user đó",
  },
);

/**
 * Trả lời hỏi thăm của `focus:check` (một phím).
 * Hướng: client → world.
 * Gửi: client (hoặc REST từ thông báo đẩy, khi đó api phát BusEvent `focus.confirmed`). Nhận: world. Không cần ack.
 */
export const FocusConfirm = defineMessage(
  "focus:confirm",
  { focusSessionId: Id, checkId: Id },
  {
    direction: "c2s",
    summary: "Trả lời hỏi thăm (một phím). Có thể trả lời qua REST từ thông báo đẩy.",
    rate: { max: 1, perMs: 1000 },
  },
);

/**
 * Phiên tập trung đã kết thúc, kèm số phút được tính (`focusedMinutes`).
 * Hướng: world → client.
 * Gửi: world. Nhận: user đó. Xu do worker cộng sau, báo bằng `wallet:changed`.
 */
export const FocusEnded = defineMessage(
  "focus:ended",
  {
    focusSessionId: Id,
    reason: z.enum(FOCUS_END_REASONS),
    startedAt: EpochMs,
    endedAt: EpochMs,
    /** Số phút được tính (không gồm phần sau lần trả lời hỏi thăm cuối nếu check_missed). Xu do worker cộng sau, báo bằng wallet:changed. */
    focusedMinutes: z.int().nonnegative(),
    t: EpochMs,
  },
  { direction: "s2c", summary: "Phiên tập trung kết thúc.", audience: "user đó" },
);

// ---------- nhịp chung ----------

/**
 * Bật nhịp chung (ZoneRhythm) cho zone đang đứng; người bật tự nhập nhịp.
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, phát `rhythm:state` cho zone.
 */
export const RhythmStart = defineMessage(
  "rhythm:start",
  { clientMsgId: ClientMsgId, rhythm: ZoneRhythmKind },
  {
    direction: "c2s",
    summary: "Bật nhịp chung cho zone đang đứng. Người bật tự nhập nhịp.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

/**
 * Tắt nhịp chung của zone đang đứng (ai trong zone cũng tắt được, đề xuất).
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, phát `rhythm:state` với `zoneRhythm: null`.
 */
export const RhythmStop = defineMessage(
  "rhythm:stop",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Tắt nhịp chung của zone đang đứng (ai trong zone cũng tắt được, đề xuất).",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

/**
 * Nhập nhịp chung đang chạy của zone đang đứng (vào giữa chừng thì nhập chu kỳ đang chạy).
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, phát `rhythm:state`.
 */
export const RhythmJoin = defineMessage(
  "rhythm:join",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Nhập nhịp chung đang chạy của zone đang đứng (vào giữa chừng thì nhập chu kỳ đang chạy).",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

/**
 * Rời nhịp chung nhưng vẫn ở trong zone (ra khỏi zone thì tự rời).
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, phát `rhythm:state`.
 */
export const RhythmLeave = defineMessage(
  "rhythm:leave",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Rời nhịp chung (vẫn ở trong zone). Ra khỏi zone thì tự rời.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

/**
 * Trạng thái nhịp chung của zone đổi (bật, tắt, có người nhập/rời, đổi pha). `zoneRhythm: null` là zone không còn nhịp chung.
 * Hướng: world → client.
 * Gửi: world. Nhận: người trong zone (bản rút gọn nằm trong `ZoneState` cho cả xóm).
 */
export const RhythmState = defineMessage(
  "rhythm:state",
  {
    zoneId: Id,
    /** null = zone không còn nhịp chung. */
    zoneRhythm: ZoneRhythm.nullable(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Trạng thái nhịp chung của zone đổi (bật, tắt, có người nhập/rời, đổi pha).",
    audience: "người trong zone (bản rút gọn trong ZoneState cho cả space)",
  },
);
