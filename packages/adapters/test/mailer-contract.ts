import { describe, expect, test } from "bun:test";
import type { MagicLinkMail, Mailer } from "@xom/core/ports/mailer";

export function testMailerContract(
  name: string,
  makeMailer: () => Mailer,
  inspectLastSent?: () => Promise<MagicLinkMail | undefined> | MagicLinkMail | undefined,
) {
  describe(`Mailer contract: ${name}`, () => {
    test("sends magic link containing /auth/verify URL and recipient email", async () => {
      const mailer = makeMailer();
      const mail: MagicLinkMail = {
        to: "thanh@example.vn",
        url: "https://xom.app/auth/verify?token=sample-magic-token",
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      };

      await expect(mailer.sendMagicLink(mail)).resolves.toBeUndefined();

      if (inspectLastSent) {
        const sent = await inspectLastSent();
        expect(sent).toBeDefined();
        expect(sent?.to).toBe("thanh@example.vn");
        expect(sent?.url).toContain("/auth/verify");
        expect(sent?.expiresAt).toBeInstanceOf(Date);
      }
    });
  });
}
