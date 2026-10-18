/** Hồ sơ người dùng do nhà cung cấp danh tính (Google) trả về sau khi đăng nhập. */
export interface IdentityProfile {
  /** Mã định danh ổn định của người dùng ở nhà cung cấp (Google `sub`). */
  subject: string;
  /** Email theo nhà cung cấp. */
  email: string;
  /** Nhà cung cấp đã xác minh email này chưa. */
  emailVerified: boolean;
  /** Tên hiển thị ở nhà cung cấp; `null` nếu không có. */
  name: string | null;
  /** URL ảnh ở nhà cung cấp; `null` nếu không có. */
  pictureUrl: string | null;
}

/** Port nhà cung cấp danh tính ngoài (Google OAuth 2.0, luồng authorization-code). Api gọi khi đăng nhập bằng Google. */
export interface IdentityProvider {
  /** URL để chuyển trình duyệt tới trang đăng nhập. `state` là chuỗi mờ, được trả nguyên về callback. */
  authUrl(state: string): string;
  /** Đổi `code` ở callback lấy hồ sơ người dùng. Ném lỗi nếu `code` sai. */
  exchange(code: string): Promise<IdentityProfile>;
}
