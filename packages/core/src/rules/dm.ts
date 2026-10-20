/**
 * Quyền nhắn tin riêng (`dm`). Nguồn: spec/02-domain.md (`UserSettings.privacy.dmFrom`), spec/04-realtime.md §9.
 * Hàm thuần: services nạp dữ kiện từ DB rồi gọi hàm này.
 */
import type { DM_AUDIENCES } from "@xom/protocol/enums";

/** Ai được nhắn tin riêng cho mình: `everyone`, `shared_spaces`, `following`, `nobody`. Lấy từ `DM_AUDIENCES` của protocol. */
export type DmAudience = (typeof DM_AUDIENCES)[number];

/** Giá trị mặc định của `privacy.dmFrom` (spec/02): chung ít nhất một xóm. */
export const DEFAULT_DM_AUDIENCE: DmAudience = "shared_spaces";

/** Kết quả quyết định: `ok` gửi được, `forbidden` người nhận chặn theo cài đặt riêng tư. */
export type DmDecision = "ok" | "forbidden";

/** Dữ kiện đầu vào của {@link decideDm}. Hai cờ chỉ cần đúng khi `dmFrom` tương ứng. */
export interface DmFacts {
  /** Giá trị `privacy.dmFrom` của người nhận (chuỗi lạ coi như `nobody`). */
  dmFrom: string;
  /** Người gửi và người nhận cùng là thành viên của ít nhất một xóm. */
  sharesSpace: boolean;
  /** Người nhận theo dõi người gửi (không phải chiều ngược lại). */
  recipientFollowsSender: boolean;
}

/**
 * Người gửi có được nhắn riêng cho người nhận không, theo `dmFrom` của người nhận.
 * `everyone` luôn `ok`; `shared_spaces` cần chung xóm; `following` cần người nhận theo dõi người gửi; `nobody` và giá trị không biết thì `forbidden`.
 */
export function decideDm(f: DmFacts): DmDecision {
  switch (f.dmFrom) {
    case "everyone":
      return "ok";
    case "shared_spaces":
      return f.sharesSpace ? "ok" : "forbidden";
    case "following":
      return f.recipientFollowsSender ? "ok" : "forbidden";
    default:
      return "forbidden";
  }
}
