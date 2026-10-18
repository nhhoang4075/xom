import { describe, expect, test } from "bun:test";
import {
  ConsoleMailer,
  createAdapters,
  createMailer,
  FakeClock,
  FakeIdentityProvider,
  GoogleIdentityProvider,
  HmacTokenSigner,
  ResendMailer,
  systemIds,
} from "../src/index.ts";

describe("HmacTokenSigner", () => {
  const clock = new FakeClock();
  const signer = new HmacTokenSigner("test-secret-0123456789", clock);

  test("round trip, tamper and expiry", async () => {
    const t = await signer.sign({ sub: "u1" }, 60);
    expect((await signer.verify(t))?.sub).toBe("u1");
    const [body, sig] = t.split(".") as [string, string];
    expect(await signer.verify(`${body}x.${sig}`)).toBeNull();
    expect(await signer.verify("garbage")).toBeNull();
    expect(await new HmacTokenSigner("another-secret-0123456", clock).verify(t)).toBeNull();
    clock.advance(61_000);
    expect(await signer.verify(t)).toBeNull();
  });
});

describe("ids", () => {
  test("token is url safe and unique, uuid is v7", () => {
    const a = systemIds.token();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(systemIds.token()).not.toBe(a);
    expect(systemIds.uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  });
});

describe("mailers", () => {
  const mail = { to: "an@ex.vn", url: "https://xom.app/x?t=1", expiresAt: new Date(Date.now() + 900_000) };

  test("ConsoleMailer logs and records", async () => {
    const lines: string[] = [];
    const m = new ConsoleMailer((l) => lines.push(l));
    await m.sendMagicLink(mail);
    expect(lines[0]).toContain(mail.url);
    expect(m.sent).toHaveLength(1);
  });

  test("ResendMailer POSTs JSON over HTTPS with bearer key", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await new ResendMailer({ apiKey: "re_1", from: "Xóm <a@xom.app>", fetch: fakeFetch }).sendMagicLink(mail);
    expect(seen?.url).toBe("https://api.resend.com/emails");
    const headers = new Headers(seen?.init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_1");
    expect(JSON.parse(seen?.init.body as string).to).toEqual(["an@ex.vn"]);
  });

  test("ResendMailer throws on non-2xx", async () => {
    const f = (async () => new Response("no", { status: 422 })) as unknown as typeof fetch;
    expect(new ResendMailer({ apiKey: "k", from: "f", fetch: f }).sendMagicLink(mail)).rejects.toThrow("422");
  });

  test("createMailer stops at boot when resend is misconfigured", () => {
    expect(() => createMailer({ MAILER: "resend" })).toThrow("RESEND_API_KEY");
    expect(() => createMailer({ MAILER: "smtp" })).toThrow("Unknown MAILER");
    expect(createMailer({})).toBeInstanceOf(ConsoleMailer);
  });
});

describe("identity", () => {
  test("Google authUrl carries client, redirect and state", () => {
    const g = new GoogleIdentityProvider({ clientId: "cid", clientSecret: "s", redirectUri: "http://a/cb" });
    const u = new URL(g.authUrl("st"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("state")).toBe("st");
    expect(u.searchParams.get("client_id")).toBe("cid");
  });

  test("Google exchange: token endpoint then userinfo", async () => {
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(url);
      if (url.includes("oauth2.googleapis.com"))
        return new Response(JSON.stringify({ access_token: "at" }), { status: 200 });
      return new Response(
        JSON.stringify({ sub: "g1", email: "an@gmail.com", email_verified: true, name: "An" }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const g = new GoogleIdentityProvider({ clientId: "c", clientSecret: "s", redirectUri: "r", fetch: f });
    const p = await g.exchange("code");
    expect(p).toMatchObject({ subject: "g1", email: "an@gmail.com", emailVerified: true });
    expect(calls).toHaveLength(2);
  });

  test("FakeIdentityProvider treats the code as an email", async () => {
    const p = await new FakeIdentityProvider().exchange("bao@ex.vn");
    expect(p).toMatchObject({ email: "bao@ex.vn", emailVerified: true });
  });

  test("createAdapters needs SESSION_SECRET", () => {
    expect(() => createAdapters({})).toThrow("SESSION_SECRET");
    expect(createAdapters({ SESSION_SECRET: "x".repeat(32) }).mailer).toBeInstanceOf(ConsoleMailer);
  });
});
