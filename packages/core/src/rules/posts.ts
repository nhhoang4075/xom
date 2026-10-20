/**
 * Luật ai đọc được một bài đăng. Nguồn: spec/02-domain.md (bảng đối tượng đọc của bài đăng).
 * Bản SQL tương ứng (lọc ngay trong truy vấn bảng tin) ở `packages/services/src/social/feed.ts`; hai bản phải cùng nghĩa.
 */
import type { POST_AUDIENCES } from "@xom/protocol/enums";

/** Đối tượng đọc của bài: `members`, `public` (bài trong xóm), `followers`, `friends`, `public` (bài cá nhân). */
export type PostAudience = (typeof POST_AUDIENCES)[number];

/** Dữ kiện để quyết định một người xem có đọc được một bài không. */
export interface CanReadPostInput {
  viewerId: string;
  authorId: string;
  /** Xóm của bài; null = bài cá nhân. */
  spaceId: string | null;
  audience: PostAudience;
  /** Xóm của bài đang `private` (chỉ có nghĩa với bài trong xóm). */
  spaceIsPrivate: boolean;
  /** Người xem đang là thành viên của xóm của bài. */
  isMember: boolean;
  /** Người xem theo dõi tác giả. */
  viewerFollowsAuthor: boolean;
  /** Tác giả theo dõi người xem. */
  authorFollowsViewer: boolean;
}

/**
 * Người xem có đọc được bài không. Tác giả luôn đọc được bài của mình.
 * - Bài trong xóm: `members` = thành viên hiện tại; `public` = ai cũng đọc nếu xóm không `private` (xóm chuyển `private` thì bài `public` cũ hoạt động như `members`).
 * - Bài cá nhân: `followers` = người theo dõi tác giả; `friends` = theo dõi lẫn nhau; `public` = ai cũng đọc.
 * Tổ hợp không hợp lệ (bài cá nhân `members`, bài trong xóm `followers`/`friends`) chỉ thành viên (bài xóm) hoặc không ai (bài cá nhân) đọc được.
 */
export function canReadPost(input: CanReadPostInput): boolean {
  if (input.viewerId === input.authorId) return true;
  if (input.spaceId !== null) {
    if (input.audience === "public" && !input.spaceIsPrivate) return true;
    return input.isMember;
  }
  switch (input.audience) {
    case "public":
      return true;
    case "followers":
      return input.viewerFollowsAuthor;
    case "friends":
      return input.viewerFollowsAuthor && input.authorFollowsViewer;
    default:
      return false;
  }
}
