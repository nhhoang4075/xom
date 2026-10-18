/**
 * Băm SHA-256, trả chuỗi hex chữ thường.
 * Chỉ dùng cho token ngẫu nhiên 256-bit nên băm nhanh là đủ, không cần salt. DB chỉ lưu bản băm, không lưu token gốc.
 */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
