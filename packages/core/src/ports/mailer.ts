/** Nội dung thư đăng nhập bằng magic link. */
export interface MagicLinkMail {
  /** Địa chỉ email người nhận. */
  to: string;
  /** URL đầy đủ người dùng bấm vào (trỏ về web app, web gọi tiếp `POST /auth/email/verify`). */
  url: string;
  /** Thời điểm link hết hạn. */
  expiresAt: Date;
}

/**
 * Port gửi email giao dịch qua HTTPS API (không dùng SMTP vì Railway chặn).
 * Adapter thật: Resend. Bản giả: in link ra console.
 */
export interface Mailer {
  /** Gửi thư chứa magic link đăng nhập tới `mail.to`. */
  sendMagicLink(mail: MagicLinkMail): Promise<void>;
}
