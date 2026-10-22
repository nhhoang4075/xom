const enc = new TextEncoder();

/**
 * Băm SHA-256, trả chuỗi hex chữ thường.
 * Chỉ dùng cho token ngẫu nhiên 256-bit nên băm nhanh là đủ, không cần salt. DB chỉ lưu bản băm, không lưu token gốc.
 */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA256 của `input` bằng khoá `secret`, mã hoá base64url không padding (43 ký tự, cùng dạng token ngẫu nhiên 256-bit). */
export async function hmacSha256Base64Url(secret: string, input: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(input)));
  let s = "";
  for (const b of mac) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * Chuẩn hoá JSON theo thứ tự khoá alphabet (canonical JSON) để băm nhất quán giữa các lần gọi.
 */
export function canonicalJson(obj: unknown): string {
  if (obj === null || typeof obj !== "object") return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((obj as Record<string, unknown>)[k])}`).join(",")}}`;
}
