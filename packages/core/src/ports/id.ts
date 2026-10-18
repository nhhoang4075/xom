/** Port sinh định danh và bí mật khó đoán, để service không tự gọi crypto/random. */
export interface IdGenerator {
  /** UUIDv7 dạng chuỗi, dùng làm ID thực thể (xem glossary, mục ID). */
  uuid(): string;
  /** Sinh `bytes` byte ngẫu nhiên mã hoá base64url (không padding). Dùng cho refresh token, magic link và connection token. */
  token(bytes?: number): string;
}
