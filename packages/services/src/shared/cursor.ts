import { AppError } from "#src/shared/errors.ts";
import { hmacSha256Base64Url } from "#src/shared/hash.ts";

/** Loại danh sách của cursor: nằm trong phần được ký nên cursor của danh sách này không dùng được cho danh sách khác. */
export type CursorKind =
  | "members"
  | "feed"
  | "userPosts"
  | "userSpaces"
  | "spacePosts"
  | "followers"
  | "following"
  | "spaces"
  | "collab_docs"
  | "ledger"
  | "space_chat"
  | "dm_threads"
  | "dm_messages"
  | "files"
  | "recordings"
  | "files_trash"
  | "notifications"
  | "comments"
  | "fund_ledger"
  | "space_purchases"
  | "focus_sessions"
  | "join_requests"
  | "space_bans"
  | "reports"
  | "search";

const enc = new TextEncoder();
const dec = new TextDecoder();

const invalid = () => new AppError("validation_failed", "Cursor không hợp lệ.");

/** So sánh hai chuỗi trong thời gian không phụ thuộc vị trí byte khác nhau đầu tiên. */
function timingSafeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * Mã hoá cursor phân trang (spec/05 §4): `base64url(JSON [sortKey, id]) "." HMAC-SHA256(secret, kind "." payload)`.
 * `sortKey` là khoá sắp xếp của hàng cuối trang (chuỗi), `id` là ID hàng đó. Server ký bằng khoá riêng cho cursor (`cursorSecret`) để client không sửa được; cursor không hết hạn.
 */
export async function encodeCursor(
  secret: string,
  kind: CursorKind,
  p: { sortKey: string; id: string },
): Promise<string> {
  const payload = Buffer.from(JSON.stringify([p.sortKey, p.id])).toString("base64url");
  return `${payload}.${await hmacSha256Base64Url(secret, `${kind}.${payload}`)}`;
}

/**
 * Giải mã cursor của {@link encodeCursor}: kiểm chữ ký (so sánh thời gian hằng) và `kind`, trả `{ sortKey, id }`.
 * Cursor bị sửa, giả, hỏng hoặc của danh sách khác thì ném `validation_failed`.
 */
export async function decodeCursor(
  secret: string,
  kind: CursorKind,
  cursor: string,
): Promise<{ sortKey: string; id: string }> {
  const parts = cursor.split(".");
  const [payload, mac] = parts;
  if (parts.length !== 2 || !payload || !mac) throw invalid();
  if (!timingSafeEqual(mac, await hmacSha256Base64Url(secret, `${kind}.${payload}`))) throw invalid();
  try {
    const v: unknown = JSON.parse(dec.decode(Buffer.from(payload, "base64url")));
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && typeof v[1] === "string")
      return { sortKey: v[0], id: v[1] };
  } catch {
    // fall through: a validly signed but malformed payload is still an invalid cursor
  }
  throw invalid();
}
