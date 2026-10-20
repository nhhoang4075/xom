// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const UNSAFE_CHARS = /[\x00-\x1f\x7f\s]/;

/**
 * Chống open redirect: phân giải `p` theo origin của web như trình duyệt rồi chỉ chấp nhận nếu vẫn cùng origin.
 * Trả `pathname + search + hash`, hoặc `null` nếu quá 200 ký tự, có ký tự điều khiển/khoảng trắng (kể cả dạng %-mã hoá), khác origin hoặc bắt đầu bằng `//`.
 */
export function safeRedirectPath(p: string | null | undefined, webOrigin: string): string | null {
  if (!p || p.length > 200 || UNSAFE_CHARS.test(p)) return null;
  let url: URL;
  try {
    url = new URL(p, webOrigin);
  } catch {
    return null;
  }
  if (url.origin !== new URL(webOrigin).origin) return null;
  const out = url.pathname + url.search + url.hash;
  // percent-encoded control chars / whitespace (e.g. "/%09/evil.com") and protocol-relative leftovers
  try {
    if (UNSAFE_CHARS.test(decodeURIComponent(out))) return null;
  } catch {
    return null;
  }
  if (!out.startsWith("/") || out.startsWith("//")) return null;
  return out;
}
