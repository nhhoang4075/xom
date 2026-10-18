export interface MagicLinkMail {
  to: string;
  /** Full URL the user clicks (points at the web app, which then calls POST /auth/email/verify). */
  url: string;
  expiresAt: Date;
}

/**
 * Sends transactional email over an HTTPS API (no SMTP: Railway blocks it).
 * Real adapter: Resend. Fake: prints the link to the console.
 */
export interface Mailer {
  sendMagicLink(mail: MagicLinkMail): Promise<void>;
}
