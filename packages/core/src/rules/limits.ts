/**
 * Giới hạn và hằng số vận hành (chat, file, presence, lịch). Nguồn: spec/02-domain.md §4.
 */

/** Số mili giây trong 1 giây. */
export const SECOND_MS = 1_000;
export const TEMPLATE_MAX_MEMBERS = 50;
const MIN = 60 * SECOND_MS;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
export const RECORDING_RETENTION_MS = 30 * DAY;
const MB = 1024 ** 2;
const GB = 1024 ** 3;

/** Presence chuyển `away` khi không có thao tác 10 phút (ms). Chỉ để hiển thị, không ảnh hưởng thưởng. Spec 02 §4. */
export const PRESENCE_AWAY_AFTER_MS = 10 * MIN;

/** Giới hạn chat. Thời gian tính bằng ms, độ dài tính bằng ký tự. Spec 02 §4. */
export const CHAT = {
  /** Số ký tự tối đa mỗi tin (đề xuất). */
  maxLength: 2_000,
  /** Chống spam (đề xuất): tối đa 5 tin / 5 giây và 30 tin / phút mỗi user. */
  burst: { count: 5, windowMs: 5 * SECOND_MS },
  sustained: { count: 30, windowMs: MIN },
  /** Vào zone thấy 50 tin gần nhất trong 24 giờ (đã chốt). */
  zoneHistory: { count: 50, windowMs: DAY },
  /** Bong bóng trên đầu avatar 4 giây (đã chốt). */
  bubbleMs: 4 * SECOND_MS,
  /** Người gửi sửa/xoá tin của mình trong 15 phút (đề xuất); xoá thì luôn được. */
  editWindowMs: 15 * MIN,
} as const;

/** User có được gửi thêm một tin lúc `now` không, dựa trên các mốc gửi gần đây (`sentAtHistory`, epoch ms). Chặn khi vượt `CHAT.burst` hoặc `CHAT.sustained`. */
export function chatAllowed(sentAtHistory: readonly number[], now: number): boolean {
  const inBurst = sentAtHistory.filter((t) => now - t < CHAT.burst.windowMs).length;
  const inMinute = sentAtHistory.filter((t) => now - t < CHAT.sustained.windowMs).length;
  return inBurst < CHAT.burst.count && inMinute < CHAT.sustained.count;
}

/** Giới hạn tệp tải lên (tài liệu). Dung lượng tính bằng byte, thời gian bằng ms. Spec 02 §4. */
export const FILES = {
  maxFileBytes: 25 * MB,
  /** 1 GB/space; cấp xóm ≥ 3: 3 GB (SPACE_LEVELS.storageBytes). */
  spaceQuotaBytes: 1 * GB,
  presignedPutTtlMs: 5 * MIN,
  /** URL tải xuống ký ngắn hạn (đề xuất). */
  presignedGetTtlMs: 5 * MIN,
  softDeleteRetentionMs: 30 * DAY,
  abandonedUploadMs: 24 * HOUR,
  /** Đủ 3 báo cáo từ 3 người khác nhau thì tự ẩn chờ Owner/Admin xem (đề xuất). */
  autoHideReports: 3,
  allowedExtensions: ["pdf", "png", "jpg", "jpeg", "gif", "webp", "docx", "pptx", "xlsx", "txt", "md", "zip"],
  /** Mở trực tiếp trên trình duyệt; còn lại `Content-Disposition: attachment`. */
  inlineExtensions: ["pdf", "png", "jpg", "jpeg", "gif", "webp"],
  /** Thư mục mặc định cho file gửi trong chat. */
  chatFolder: "Từ chat",
} as const;

/** Hằng số vòng đời sự kiện (meetup). Thời gian tính bằng ms. Spec 02 §4.4. */
export const MEETUP = {
  reminderBeforeMs: 10 * MIN,
  reminderToleranceMs: 30_000,
  minDurationMs: 5 * MIN,
  maxDurationMs: 12 * HOUR,
  /** Đến đúng giờ: vào zone tổ chức trong [bắt đầu − 10 phút, bắt đầu + 5 phút] (đề xuất). */
  onTimeEarlyMs: 10 * MIN,
  onTimeLateMs: 5 * MIN,
  /** Có mặt: ở trong zone tổ chức ≥ min(10 phút, 50% thời lượng) trong giờ sự kiện (đề xuất). */
  attendanceMinMs: 10 * MIN,
  attendanceMinRatio: 0.5,
  /** Lặp lại: sinh tối đa 52 lần, không quá 1 năm (đề xuất). */
  maxOccurrences: 52,
} as const;

/** Giá trị mặc định của lời mời: hết hạn sau 7 ngày (`defaultTtlMs`, ms), tối đa 100 lượt dùng (`maxUses`) (đề xuất). */
export const INVITE = { defaultTtlMs: 7 * DAY, maxUses: 100 } as const;

/** Xoá tài khoản: chờ 14 ngày (ms) trước khi xoá cứng; đăng nhập lại trong thời gian này là huỷ xoá (đề xuất). */
export const ACCOUNT_DELETION_GRACE_MS = 14 * DAY;

/** Kết nối realtime của world. Nguồn: spec/04-realtime.md §2, §4, §5. */

/** `space:join` phải đến trong 10 giây (ms) kể từ khi mở WebSocket, nếu không đóng với `idle_timeout`. Spec 04 §2. */
export const JOIN_TIMEOUT_MS = 10 * SECOND_MS;
/** Không nhận frame nào trong 45 giây (ms) thì đóng với `idle_timeout`. Spec 04 §2. */
export const IDLE_TIMEOUT_MS = 45 * SECOND_MS;
/** Frame lớn nhất (byte) runtime nhận trước khi đóng socket ngay với mã 1009; frame 4-16 KB vẫn nhận `payload_too_large`. Spec 04 §2. */
export const MAX_FRAME_BYTES = 16 * 1024;
/** World nhớ `clientMsgId` của mỗi người dùng trong 5 phút (ms) để khử trùng. Spec 04 §4. */
export const DEDUP_TTL_MS = 5 * MIN;
/** Gửi quá `ABUSE_FACTOR` lần mức cho phép trong `ABUSE_WINDOW_MS` là lạm dụng nặng, world đóng connection. Spec 04 §5. */
export const ABUSE_FACTOR = 5;
/** Độ dài cửa sổ (ms) đếm lạm dụng nặng: 10 giây. Spec 04 §5. */
export const ABUSE_WINDOW_MS = 10 * SECOND_MS;

/** World cập nhật `zone_visits.last_seen_at` của các lượt đang mở theo lô, tối đa 30 giây (ms) một lần. Spec 06 (`zone_visits`), spec/_decisions.md "Đóng lượt `zone_visits` khi world khởi động lại". */
export const ZONE_VISIT_TOUCH_MS = 30 * SECOND_MS;
