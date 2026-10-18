import type { MagicLinkMail, Mailer } from "@xom/core/ports/mailer";

/** Dev/test: prints the link and keeps it in `sent` so tests can read it. */
export class ConsoleMailer implements Mailer {
  readonly sent: MagicLinkMail[] = [];
  constructor(private log: (line: string) => void = (l) => console.log(l)) {}

  async sendMagicLink(mail: MagicLinkMail): Promise<void> {
    this.sent.push(mail);
    this.log(`[mail] magic link for ${mail.to}: ${mail.url}`);
  }
}

export interface ResendOptions {
  apiKey: string;
  /** e.g. `Xóm <login@xom.app>` */
  from: string;
  fetch?: typeof fetch;
  baseUrl?: string;
}

/** Resend over HTTPS (https://resend.com/docs/api-reference/emails/send-email). No SMTP. */
export class ResendMailer implements Mailer {
  private fetchFn: typeof fetch;
  private endpoint: string;

  constructor(private opts: ResendOptions) {
    this.fetchFn = opts.fetch ?? fetch;
    this.endpoint = `${opts.baseUrl ?? "https://api.resend.com"}/emails`;
  }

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
