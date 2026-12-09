import type { Clock } from "@xom/core/ports/clock";
import type { TokenCheck, TokenSigner } from "@xom/core/ports/token-signer";
import { createRemoteJWKSet, customFetch, errors, type FetchImplementation, jwtVerify } from "jose";
import { ACCESS_TOKEN_ISSUER } from "./eddsa.ts";

export const JWKS_CACHE_MS = 3_600_000;
export const JWKS_COOLDOWN_MS = 30_000;

export class JwksTokenVerifier implements Pick<TokenSigner, "verify"> {
  private keys: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    url: URL,
    private clock: Clock,
    fetchFn?: FetchImplementation,
  ) {
    this.keys = createRemoteJWKSet(url, {
      cacheMaxAge: JWKS_CACHE_MS,
      cooldownDuration: JWKS_COOLDOWN_MS,
      ...(fetchFn ? { [customFetch]: fetchFn } : {}),
    });
  }

  async verify(token: string, audience: string): Promise<TokenCheck> {
    try {
      const { payload } = await jwtVerify(token, this.keys, {
        algorithms: ["EdDSA"],
        issuer: ACCESS_TOKEN_ISSUER,
        audience,
        currentDate: this.clock.now(),
        requiredClaims: ["iat", "exp"],
      });
      return { ok: true, claims: payload as Record<string, unknown> };
    } catch (e) {
      return { ok: false, reason: e instanceof errors.JWTExpired ? "expired" : "invalid" };
    }
  }
}
