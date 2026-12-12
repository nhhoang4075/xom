import type { RejectedView } from "#src/lib/world/model.ts";

/**
 * Chuyển mã lỗi `message:rejected` của chat thành thông báo thân thiện.
 * Tuân thủ spec/10-ui.md §3: nói chuyện gì xảy ra + làm gì tiếp, không đổ lỗi.
 */
export function formatChatError(
  rejected: RejectedView,
  channel: "space" | "zone" | "dm" = "space",
  sent: { mentionAll?: boolean } = {},
): string {
  switch (rejected.code) {
    case "rate_limited": {
      if (rejected.retryAfterMs && rejected.retryAfterMs > 0) {
        const seconds = Math.max(1, Math.ceil(rejected.retryAfterMs / 1000));
        return `Chờ ${seconds} giây trước khi gửi tiếp.`;
      }
      return "Gửi tin nhắn quá nhanh. Vui lòng chờ một lúc rồi thử lại.";
    }
    case "not_in_zone":
      return "Cần vào trong phòng để gửi tin nhắn vào kênh này.";
    case "zone_locked":
      return "Phòng đang khoá. Cần được mở khoá để gửi tin.";
    case "zone_private":
      return "Phòng riêng tư. Cần quyền truy cập để gửi tin.";
    case "knock_pending":
      return "Yêu cầu xin vào phòng đang chờ duyệt.";
    case "forbidden":
      if (sent.mentionAll)
        return "Chỉ chủ xóm và quản trị viên được nhắc @all. Hãy gửi lại mà không có @all.";
      if (channel === "dm") return "Người này không nhận tin nhắn trực tiếp từ bạn.";
      return "Chưa có quyền gửi tin nhắn trong kênh này.";
    default:
      return "Chưa gửi được tin nhắn. Vui lòng thử lại sau.";
  }
}
