import type { MagicLinkMail, Mailer } from "@xom/core/ports/mailer";

export class ConsoleMailer implements Mailer {
  readonly sent: MagicLinkMail[] = [];
  constructor(private log: (line: string) => void = (l) => console.log(l)) {}

  async sendMagicLink(mail: MagicLinkMail): Promise<void> {
    this.sent.push(mail);
    this.log(`[mail] magic link for ${mail.to}: ${mail.url}`);
  }
}
