// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const UNSAFE_CHARS = /[\x00-\x1f\x7f\s\\]/;
const BASE = "http://xom.invalid";

/**
 * Làm sạch đường dẫn "đi tiếp sau khi đăng nhập" (`?next=`) để không bị chuyển hướng ra ngoài (open redirect).
 * Chỉ giữ đường dẫn cùng origin, dài tối đa 200 ký tự, không ký tự điều khiển/khoảng trắng; trả `pathname + search + hash`, hoặc `/` nếu không an toàn.
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || raw.length > 200 || !raw.startsWith("/") || UNSAFE_CHARS.test(raw)) return "/";
  let u: URL;
  try {
    u = new URL(raw, BASE);
  } catch {
    return "/";
  }
  if (u.origin !== BASE) return "/";
  const out = u.pathname + u.search + u.hash;
  return out.startsWith("//") ? "/" : out;
}

/** Lấy mã lời mời từ ô nhập: nhận mã trơn hoặc link dán vào (`https://…/invite/<mã>`); trả chuỗi rỗng nếu không ra mã. */
export function inviteCodeFrom(input: string): string {
  const t = input.trim();
  if (!t) return "";
  const m = /\/invite\/([^/?#\s]+)/.exec(t);
  return m?.[1] ?? (t.includes("/") ? "" : t);
}
