import { describe, expect, test } from "bun:test";
import type { TokenSigner } from "@xom/core/ports/token-signer";

/**
 * Bộ contract test tái sử dụng cho port {@link TokenSigner}.
 * Ký và kiểm tra token EdDSA với claims, audience, hạn sử dụng và JWKS public keys theo spec/05 §2.
 */
export function testTokenSignerContract(
  name: string,
  makeSigner: () => Promise<TokenSigner> | TokenSigner,
  advanceTime?: (seconds: number) => void,
) {
  describe(`TokenSigner contract: ${name}`, () => {
    test("signs and verifies token round trip with correct claims and audience", async () => {
      const signer = await makeSigner();
      const payload = { sub: "user-123", role: "member" };
      const token = await signer.sign(payload, { audience: "xom", ttlSeconds: 300 });
      expect(typeof token).toBe("string");
      expect(token.split(".")).toHaveLength(3);

      const verified = await signer.verify(token, "xom");
      expect(verified.ok).toBe(true);
      if (verified.ok) {
        expect(verified.claims.sub).toBe("user-123");
        expect(verified.claims.role).toBe("member");
        expect(verified.claims.aud).toBe("xom");
        expect(verified.claims.iss).toBeDefined();
        expect(typeof verified.claims.exp).toBe("number");
        expect(typeof verified.claims.iat).toBe("number");
      }
    });

    test("rejects token verified against different audience or invalid signature", async () => {
      const signer = await makeSigner();
      const token = await signer.sign({ sub: "user-123" }, { audience: "xom", ttlSeconds: 300 });

      const wrongAudience = await signer.verify(token, "other-service");
      expect(wrongAudience).toEqual({ ok: false, reason: "invalid" });

      const tampered = `${token}corrupted`;
      expect(await signer.verify(tampered, "xom")).toEqual({ ok: false, reason: "invalid" });
      expect(await signer.verify("invalid.token.payload", "xom")).toEqual({ ok: false, reason: "invalid" });
    });

    test("reports expired when token lifespan has passed", async () => {
      if (!advanceTime) return;
      const signer = await makeSigner();
      const token = await signer.sign({ sub: "user-exp" }, { audience: "xom", ttlSeconds: 10 });
      expect((await signer.verify(token, "xom")).ok).toBe(true);

      advanceTime(15);
      const expired = await signer.verify(token, "xom");
      expect(expired).toEqual({ ok: false, reason: "expired" });
    });

    test("publicKeys returns array of valid public JWKs without private key material", async () => {
      const signer = await makeSigner();
      const keys = await signer.publicKeys();
      expect(Array.isArray(keys)).toBe(true);
      expect(keys.length).toBeGreaterThan(0);

      for (const k of keys) {
        expect(k.kty).toBe("OKP");
        expect(k.crv).toBe("Ed25519");
        expect(k.alg).toBe("EdDSA");
        expect(k.use).toBe("sig");
        expect(typeof k.kid).toBe("string");
        expect(typeof k.x).toBe("string");
        expect("d" in k).toBe(false);
      }
    });
  });
}
