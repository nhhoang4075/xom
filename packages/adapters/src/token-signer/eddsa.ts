import type { Clock } from "@xom/core/ports/clock";
import type { PublicJwk, TokenCheck, TokenSigner } from "@xom/core/ports/token-signer";
import {
  type CryptoKey,
  errors,
  exportJWK,
  generateKeyPair,
  importJWK,
  type JWTHeaderParameters,
  jwtVerify,
  SignJWT,
} from "jose";
import { type Env, isLocal } from "#src/env.ts";

export const ACCESS_TOKEN_ISSUER = "https://api.xom.app";

export interface PrivateEd25519Jwk {
  kty: "OKP";
  crv: "Ed25519";
  d: string;
  x: string;
  kid: string;
}

interface LoadedKey {
  kid: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: PublicJwk;
}

const isB64Url = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v);

function asPrivateJwk(v: unknown, i: number): PrivateEd25519Jwk {
  const k = v as Partial<PrivateEd25519Jwk> | null;
  if (k?.kty !== "OKP" || k.crv !== "Ed25519" || !isB64Url(k.d) || !isB64Url(k.x))
    throw new Error(`ACCESS_TOKEN_KEYS[${i}] must be an Ed25519 private JWK (kty OKP, crv Ed25519, d, x)`);
  if (typeof k.kid !== "string" || k.kid.length === 0) throw new Error(`ACCESS_TOKEN_KEYS[${i}] needs a kid`);
  return { kty: "OKP", crv: "Ed25519", d: k.d, x: k.x, kid: k.kid };
}

async function load(jwk: PrivateEd25519Jwk): Promise<LoadedKey> {
  const privateKey = (await importJWK(jwk, "EdDSA")) as CryptoKey;
  const publicKey = (await importJWK({ kty: "OKP", crv: "Ed25519", x: jwk.x }, "EdDSA")) as CryptoKey;
  return {
    kid: jwk.kid,
    privateKey,
    publicKey,
    publicJwk: { kty: "OKP", crv: "Ed25519", x: jwk.x, kid: jwk.kid, alg: "EdDSA", use: "sig" },
  };
}

export async function generateAccessTokenKey(kid: string): Promise<PrivateEd25519Jwk> {
  const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const jwk = await exportJWK(privateKey);
  return asPrivateJwk({ ...jwk, kid }, 0);
}

export class EddsaTokenSigner implements TokenSigner {
  private keys: Promise<Map<string, LoadedKey>>;

  constructor(
    keys: PrivateEd25519Jwk[] | Promise<PrivateEd25519Jwk[]>,
    private currentKid: string,
    private clock: Clock,
  ) {
    this.keys = Promise.resolve(keys).then(async (list) => {
      const map = new Map<string, LoadedKey>();
      for (const k of list) map.set(k.kid, await load(k));
      if (!map.has(currentKid))
        throw new Error(`ACCESS_TOKEN_CURRENT_KID "${currentKid}" is not in the key set`);
      return map;
    });
    this.keys.catch(() => {});
  }

  static ephemeral(clock: Clock): EddsaTokenSigner {
    const kid = `ephemeral-${crypto.randomUUID()}`;
    return new EddsaTokenSigner(
      generateAccessTokenKey(kid).then((k) => [k]),
      kid,
      clock,
    );
  }

  async sign(
    claims: Record<string, unknown>,
    opts: { audience: string; ttlSeconds: number },
  ): Promise<string> {
    const key = (await this.keys).get(this.currentKid);
    if (!key) throw new Error("current signing key missing");
    const iat = Math.floor(this.clock.now().getTime() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "EdDSA", typ: "JWT", kid: key.kid })
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(opts.audience)
      .setIssuedAt(iat)
      .setExpirationTime(iat + opts.ttlSeconds)
      .sign(key.privateKey);
  }

  async verify(token: string, audience: string): Promise<TokenCheck> {
    const keys = await this.keys;
    try {
      const { payload } = await jwtVerify(
        token,
        (header: JWTHeaderParameters) => {
          const k = header.kid ? keys.get(header.kid) : undefined;
          if (!k) throw new errors.JWKSNoMatchingKey();
          return k.publicKey;
        },
        {
          algorithms: ["EdDSA"],
          issuer: ACCESS_TOKEN_ISSUER,
          audience,
          currentDate: this.clock.now(),
          requiredClaims: ["iat", "exp"],
        },
      );
      return { ok: true, claims: payload as Record<string, unknown> };
    } catch (e) {
      return { ok: false, reason: e instanceof errors.JWTExpired ? "expired" : "invalid" };
    }
  }

  async publicKeys(): Promise<PublicJwk[]> {
    return [...(await this.keys).values()].map((k) => k.publicJwk);
  }
}

export function accessTokenSignerFromEnv(env: Env, clock: Clock): EddsaTokenSigner {
  const raw = env.ACCESS_TOKEN_KEYS;
  if (!raw) {
    if (!isLocal(env))
      throw new Error(
        "ACCESS_TOKEN_KEYS is required when APP_ENV=production (run: bun run keys:access-token)",
      );
    return EddsaTokenSigner.ephemeral(clock);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("ACCESS_TOKEN_KEYS must be a JSON array of Ed25519 private JWKs");
  }
  if (!Array.isArray(parsed) || parsed.length === 0)
    throw new Error("ACCESS_TOKEN_KEYS must be a non-empty JSON array of Ed25519 private JWKs");
  const keys = parsed.map(asPrivateJwk);
  if (new Set(keys.map((k) => k.kid)).size !== keys.length)
    throw new Error("ACCESS_TOKEN_KEYS has duplicate kid");
  const current = env.ACCESS_TOKEN_CURRENT_KID;
  if (!current) throw new Error("ACCESS_TOKEN_CURRENT_KID is required when ACCESS_TOKEN_KEYS is set");
  if (!keys.some((k) => k.kid === current))
    throw new Error(`ACCESS_TOKEN_CURRENT_KID "${current}" is not in ACCESS_TOKEN_KEYS`);
  return new EddsaTokenSigner(keys, current, clock);
}
