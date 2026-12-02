export interface MagicLinkMail {
  to: string;
  url: string;
  expiresAt: Date;
}

export interface Mailer {
  sendMagicLink(mail: MagicLinkMail): Promise<void>;
}
