import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { SignJWT } from "jose";
import {
  EddsaTokenSigner,
  FakeClock,
  generateAccessTokenKey,
  JWKS_CACHE_MS,
  JWKS_COOLDOWN_MS,
  JwksTokenVerifier,
} from "#src/index.ts";

const url = new URL("http://api.test/.well-known/jwks.json");
const options = { audience: "xom", ttlSeconds: 900 };

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

afterEach(() => setSystemTime());

describe("JwksTokenVerifier", () => {
  test("accepts a signed token and rejects expired, foreign and missing ones", async () => {
    const clock = new FakeClock();
    const signer = EddsaTokenSigner.ephemeral(clock);
    const verifier = new JwksTokenVerifier(url, clock, async () =>
      Response.json({ keys: await signer.publicKeys() }),
    );
    const token = await signer.sign({ sub: "u1" }, options);
    expect((await verifier.verify(token, "xom")).ok).toBe(true);
    const foreign = await EddsaTokenSigner.ephemeral(clock).sign({ sub: "u1" }, options);
    expect(await verifier.verify(foreign, "xom")).toEqual({ ok: false, reason: "invalid" });
    expect(await verifier.verify("", "xom")).toEqual({ ok: false, reason: "invalid" });
    clock.advance(901_000);
    expect(await verifier.verify(token, "xom")).toEqual({ ok: false, reason: "expired" });
  });

  test("fetches the key set once while the keys are known", async () => {
    const clock = new FakeClock();
    const signer = new EddsaTokenSigner([await generateAccessTokenKey("k1")], "k1", clock);
    let fetches = 0;
    const verifier = new JwksTokenVerifier(url, clock, async () => {
      fetches++;
      return Response.json({ keys: await signer.publicKeys() });
    });
    const token = await signer.sign({ sub: "u1" }, options);
    await verifier.verify(token, "xom");
    await verifier.verify(token, "xom");
    expect(fetches).toBe(1);
  });

  test("rejects tokens signed with another algorithm or for another audience", async () => {
    const clock = new FakeClock();
    const signer = new EddsaTokenSigner([await generateAccessTokenKey("k1")], "k1", clock);
    const verifier = new JwksTokenVerifier(url, clock, async () =>
      Response.json({ keys: await signer.publicKeys() }),
    );
    const claims = {
      sub: "u1",
      iss: "https://api.xom.app",
      aud: "xom",
      iat: Math.floor(clock.now().getTime() / 1000),
      exp: Math.floor(clock.now().getTime() / 1000) + 900,
    };
    const hs256 = await new SignJWT(claims)
      .setProtectedHeader({ alg: "HS256", kid: "k1" })
      .sign(new TextEncoder().encode("a-secret-of-at-least-32-bytes-long!"));
    const unsigned = `${b64({ alg: "none", kid: "k1" })}.${b64(claims)}.`;
    expect(await verifier.verify(hs256, "xom")).toEqual({ ok: false, reason: "invalid" });
    expect(await verifier.verify(unsigned, "xom")).toEqual({ ok: false, reason: "invalid" });
    const token = await signer.sign({ sub: "u1" }, options);
    expect(await verifier.verify(token, "other")).toEqual({ ok: false, reason: "invalid" });
    expect((await verifier.verify(token, "xom")).ok).toBe(true);
  });

  test("accepts a token with a new kid after the key set is fetched again", async () => {
    const clock = new FakeClock();
    const k1 = await generateAccessTokenKey("k1");
    const k2 = await generateAccessTokenKey("k2");
    const before = new EddsaTokenSigner([k1], "k1", clock);
    const after = new EddsaTokenSigner([k1, k2], "k2", clock);
    let current = before;
    let fetches = 0;
    const verifier = new JwksTokenVerifier(url, clock, async () => {
      fetches++;
      return Response.json({ keys: await current.publicKeys() });
    });
    const start = Date.now();
    setSystemTime(new Date(start));
    expect((await verifier.verify(await before.sign({ sub: "u1" }, options), "xom")).ok).toBe(true);
    current = after;
    const rotated = await after.sign({ sub: "u1" }, options);
    setSystemTime(new Date(start + JWKS_COOLDOWN_MS + 1));
    expect((await verifier.verify(rotated, "xom")).ok).toBe(true);
    expect(fetches).toBe(2);
  });

  test("fetches the key set again after one hour", async () => {
    const clock = new FakeClock();
    const signer = new EddsaTokenSigner([await generateAccessTokenKey("k1")], "k1", clock);
    let fetches = 0;
    const verifier = new JwksTokenVerifier(url, clock, async () => {
      fetches++;
      return Response.json({ keys: await signer.publicKeys() });
    });
    const start = Date.now();
    setSystemTime(new Date(start));
    const token = await signer.sign({ sub: "u1" }, options);
    await verifier.verify(token, "xom");
    setSystemTime(new Date(start + JWKS_CACHE_MS - 1000));
    await verifier.verify(token, "xom");
    expect(fetches).toBe(1);
    setSystemTime(new Date(start + JWKS_CACHE_MS + 1000));
    await verifier.verify(token, "xom");
    expect(fetches).toBe(2);
  });
});
