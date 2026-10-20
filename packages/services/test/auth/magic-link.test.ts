/** Magic link flow. Real Postgres, own database suffix `auth_magic_link` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { consumeMagicLink, DEFAULT_CONFIG, requestMagicLink } from "#src/index.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, mailer, signUp, codeOf } = useServices("auth_magic_link");

describe("magic link", () => {
  test("is single use and creates the account", async () => {
    await requestMagicLink(deps, { email: "  Lan@Ex.vn ", redirectPath: "/s/abc" });
    const mail = mailer.sent.at(-1)!;
    expect(mail.to).toBe("lan@ex.vn");
    const token = new URL(mail.url).searchParams.get("token")!;
    const first = await consumeMagicLink(deps, { token, userAgent: "test" });
    expect(first.user.email).toBe("lan@ex.vn");
    expect(first.redirectPath).toBe("/s/abc");
    expect(first.auth.user.needsOnboarding).toBe(true);
    expect(await codeOf(consumeMagicLink(deps, { token }))).toBe("gone");
  });

  test("two concurrent consumes: exactly one wins", async () => {
    await requestMagicLink(deps, { email: "race@ex.vn" });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    const results = await Promise.allSettled([
      consumeMagicLink(deps, { token }),
      consumeMagicLink(deps, { token }),
      consumeMagicLink(deps, { token }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  test("expires after 15 minutes", async () => {
    await requestMagicLink(deps, { email: "late@ex.vn" });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    clock.advance(15 * 60 * 1000 + 1000);
    expect(await codeOf(consumeMagicLink(deps, { token }))).toBe("gone");
  });

  test("unknown token and unsafe redirect are rejected or dropped", async () => {
    expect(await codeOf(consumeMagicLink(deps, { token: "nope".repeat(10) }))).toBe("gone");
    await requestMagicLink(deps, { email: "redir@ex.vn", redirectPath: "//evil.com" });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    expect((await consumeMagicLink(deps, { token })).redirectPath).toBeNull();
  });

  test("at most 5 links per address per hour", async () => {
    const before = mailer.sent.length;
    const cooldown = (DEFAULT_CONFIG.magicLinkCooldownSeconds + 1) * 1000;
    for (let i = 0; i < DEFAULT_CONFIG.magicLinksPerHour; i++) {
      expect(await requestMagicLink(deps, { email: "spam@ex.vn" })).toBe(true);
      clock.advance(cooldown);
    }
    expect(mailer.sent.length - before).toBe(DEFAULT_CONFIG.magicLinksPerHour);
    expect(await requestMagicLink(deps, { email: "SPAM@ex.vn " })).toBe(false);
    clock.advance(3600_000 + 1000);
    expect(await requestMagicLink(deps, { email: "spam@ex.vn" })).toBe(true);
  });

  test("at most one link per cooldown, even when requested in parallel", async () => {
    const before = mailer.sent.length;
    const sent = await Promise.all(
      Array.from({ length: 12 }, () => requestMagicLink(deps, { email: "burst@ex.vn" })),
    );
    expect(sent.filter(Boolean)).toHaveLength(1);
    expect(mailer.sent.length - before).toBe(1);
    clock.advance((DEFAULT_CONFIG.magicLinkCooldownSeconds - 1) * 1000);
    expect(await requestMagicLink(deps, { email: "burst@ex.vn" })).toBe(false);
    clock.advance(2000);
    expect(await requestMagicLink(deps, { email: "burst@ex.vn" })).toBe(true);
    expect(mailer.sent.length - before).toBe(2);
  });

  test("same email logs into the same account", async () => {
    const a = await signUp("same");
    clock.advance((DEFAULT_CONFIG.magicLinkCooldownSeconds + 1) * 1000);
    await requestMagicLink(deps, { email: a.email });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    expect((await consumeMagicLink(deps, { token })).user.id).toBe(a.user.id);
  });
});
