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

/** Tuỳ chọn cho {@link ResendMailer}. */
export interface ResendOptions {
  /** Khoá API Resend. */
  apiKey: string;
  /** Người gửi, ví dụ `Xóm <login@xom.app>`. */
  from: string;
  /** Hàm `fetch` thay thế (test truyền bản giả); mặc định là `fetch` toàn cục. */
  fetch?: typeof fetch;
  /** URL gốc của API Resend; mặc định `https://api.resend.com`. */
  baseUrl?: string;
}

/**
 * Mailer thật: gửi email magic link (tiếng Việt) qua API Resend bằng HTTPS, không dùng SMTP. Ném lỗi nếu Resend trả mã không phải 2xx.
 * SDK bên thứ ba chỉ nằm ở `packages/adapters`.
 */
export class ResendMailer implements Mailer {
  private fetchFn: typeof fetch;
  private endpoint: string;

  constructor(private opts: ResendOptions) {
    this.fetchFn = opts.fetch ?? fetch;
    this.endpoint = `${opts.baseUrl ?? "https://api.resend.com"}/emails`;
  }

  /** Gửi mail đăng nhập tới `to`, ghi số phút còn lại tính từ `expiresAt` (tối thiểu 1). */
  async sendMagicLink({ to, url, expiresAt }: MagicLinkMail): Promise<void> {
    const minutes = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 60_000));
    const res = await this.fetchFn(this.endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.opts.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: this.opts.from,
        to: [to],
        subject: "Đăng nhập vào Xóm",
        text: `Bấm vào link để đăng nhập vào Xóm (dùng một lần, hết hạn sau khoảng ${minutes} phút):\n\n${url}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`,
        html: `<p>Bấm vào link để đăng nhập vào Xóm (dùng một lần, hết hạn sau khoảng ${minutes} phút):</p><p><a href="${url}">Đăng nhập</a></p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
      }),
    });
    if (!res.ok) throw new Error(`Resend responded ${res.status}: ${await res.text().catch(() => "")}`);
  }
}
