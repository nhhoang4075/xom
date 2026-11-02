import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import { Look } from "@xom/protocol";

/**
 * Diện mạo hợp lệ từ giá trị lưu ở `users.look` (jsonb). Thiếu, sai hình dạng (kể cả dữ liệu cũ trước khi
 * đổi sang bốn lớp, spec/13 mục 6) thì dùng diện mạo mặc định; không trộn từng phần của hai bản.
 */
export function resolveLook(stored: unknown): Look {
  const parsed = Look.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_LOOK;
}
