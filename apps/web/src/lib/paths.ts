/** Only same-site absolute paths are allowed as a post-login destination (no open redirect). */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  return raw;
}

/** Accepts a bare code or a pasted invite link (`https://…/invite/<code>`) and returns the code. */
export function inviteCodeFrom(input: string): string {
  const t = input.trim();
  if (!t) return "";
  const m = /\/invite\/([^/?#\s]+)/.exec(t);
  return m?.[1] ?? (t.includes("/") ? "" : t);
}
