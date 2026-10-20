import type { MagicLinkMail, Mailer } from "@xom/core/ports/mailer";

/**
 * Mailer cho dev/test: in link đăng nhập ra console và giữ trong `sent` để test đọc lại. Không gửi mail thật, nên `createMailer` từ chối dùng nó khi `APP_ENV=production`.
 */
export class ConsoleMailer implements Mailer {
  /** Các magic link đã "gửi", theo thứ tự. */
  readonly sent: MagicLinkMail[] = [];
  constructor(private log: (line: string) => void = (l) => console.log(l)) {}

  /** Ghi lại mail vào `sent` và in link ra console. */
  async sendMagicLink(mail: MagicLinkMail): Promise<void> {
    this.sent.push(mail);
    this.log(`[mail] magic link for ${mail.to}: ${mail.url}`);
  }
}
