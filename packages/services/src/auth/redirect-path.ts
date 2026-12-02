// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const UNSAFE_CHARS = /[\x00-\x1f\x7f\s]/;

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
  try {
    if (UNSAFE_CHARS.test(decodeURIComponent(out))) return null;
  } catch {
    return null;
  }
  if (!out.startsWith("/") || out.startsWith("//")) return null;
  return out;
}
