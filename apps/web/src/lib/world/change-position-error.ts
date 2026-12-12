import type { RejectedView } from "#src/lib/world/model.ts";

export function formatChangePositionError(rejected: Pick<RejectedView, "code" | "retryAfterMs">): string {
  if (rejected.code === "rate_limited") {
    if (rejected.retryAfterMs !== undefined) {
      return `Vui lòng chờ ${Math.ceil(rejected.retryAfterMs / 1000)} giây.`;
    }
    return "Chưa thể đổi vị trí lúc này. Vui lòng thử lại sau.";
  }
  if (rejected.code === "not_joined") return "Bạn cần vào xóm để đổi vị trí.";
  if (rejected.code === "unavailable") return "Chưa thể đổi vị trí lúc này. Vui lòng thử lại sau.";
  return "Không thể đổi vị trí lúc này. Vui lòng thử lại.";
}
