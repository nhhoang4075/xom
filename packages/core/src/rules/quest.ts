/**
 * Nhiệm vụ xóm: ai là người tham gia. Nguồn: spec/02-domain.md §4.7 (mục "Thưởng") và spec/06-data.md (`quest_participants`).
 * Phần thưởng (`reward_coins`, 50–300 Xu) trao đủ cho từng người tham gia, vào ví cá nhân, không tính trần ngày;
 * người không tham gia không nhận gì.
 */

/** Đóng góp tiến độ theo từng user trong kỳ của nhiệm vụ: `Map` hoặc object `{ userId: số }`. */
export type QuestContributions = ReadonlyMap<string, number> | Readonly<Record<string, number>>;

/**
 * Những user tham gia một nhiệm vụ `space`: có đóng góp tiến độ > 0 trong kỳ của nhiệm vụ (0, âm hoặc không phải số hữu hạn thì không).
 * Trả `userId` theo thứ tự tăng dần của chuỗi, ổn định với mọi thứ tự đầu vào.
 */
export function questParticipants(contributions: QuestContributions): string[] {
  const entries = contributions instanceof Map ? [...contributions] : Object.entries(contributions);
  return entries
    .filter(([, amount]) => Number.isFinite(amount) && amount > 0)
    .map(([userId]) => userId)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
