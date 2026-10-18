// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const UNSAFE_CHARS = /[\x00-\x1f\x7f\s\\]/;
const BASE = "http://xom.invalid";

/**
 * Only same-site paths are allowed as a post-login destination (no open redirect). Resolves `raw` the way a
 * browser would and keeps it only if it stays on the same origin; returns just `pathname + search + hash`.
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

/** Accepts a bare code or a pasted invite link (`https://…/invite/<code>`) and returns the code. */
export function inviteCodeFrom(input: string): string {
  const t = input.trim();
  if (!t) return "";
  const m = /\/invite\/([^/?#\s]+)/.exec(t);
  return m?.[1] ?? (t.includes("/") ? "" : t);
}
