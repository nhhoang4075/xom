import { describe, expect, test } from "bun:test";
import { EddsaTokenSigner, FakeClock, generateAccessTokenKey, JwksTokenVerifier } from "#src/index.ts";

const url = new URL("http://api.test/.well-known/jwks.json");
const options = { audience: "xom", ttlSeconds: 900 };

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
});
