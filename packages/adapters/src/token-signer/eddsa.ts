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

/** Hằng số: `iss` của mọi JWT do api ký (spec/05 §2). */
export const ACCESS_TOKEN_ISSUER = "https://api.xom.app";

/** Khoá riêng Ed25519 dạng JWK (`kty: OKP`, `crv: Ed25519`, `d`, `x`) kèm `kid`, như trong `ACCESS_TOKEN_KEYS`. */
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

/** Kiểm một phần tử của `ACCESS_TOKEN_KEYS`: phải là khoá riêng Ed25519 có `kid`; sai thì ném lỗi (không in khoá). */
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

/** Sinh một khoá riêng Ed25519 mới dạng JWK kèm `kid` (dùng cho `ACCESS_TOKEN_KEYS` và khoá tạm ở dev/test). */
export async function generateAccessTokenKey(kid: string): Promise<PrivateEd25519Jwk> {
  const { privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const jwk = await exportJWK(privateKey);
  return asPrivateJwk({ ...jwk, kid }, 0);
}

/**
 * Ký và kiểm JWT EdDSA (Ed25519) bằng `jose` (spec/05 §2): header `alg: EdDSA`, `typ: JWT`, `kid`; claim `iss` = {@link ACCESS_TOKEN_ISSUER}, `aud`, `iat`, `exp`.
 * Giữ nhiều khoá theo `kid`: ký bằng khoá hiện tại, kiểm và công bố (JWKS) mọi khoá, nên xoay khoá không làm hỏng token đang sống.
 * Giờ lấy từ {@link Clock} đã tiêm vào (cả `iat`/`exp` lúc ký lẫn hạn lúc kiểm).
 */
export class EddsaTokenSigner implements TokenSigner {
  private keys: Promise<Map<string, LoadedKey>>;

  /**
   * `keys` là khoá riêng (hoặc promise của chúng, ví dụ khoá tạm vừa sinh); `currentKid` là khoá dùng để ký, phải có trong `keys`.
   * Khoá sai dạng làm promise bị từ chối, nên lời gọi ký/kiểm đầu tiên ném lỗi; {@link accessTokenSignerFromEnv} kiểm dạng ngay lúc khởi động.
   */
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
    // surfaced on the first sign/verify; avoid an unhandled rejection before that
    this.keys.catch(() => {});
  }

  /** Khoá tạm sinh lúc chạy (một khoá, `kid` ngẫu nhiên): chỉ cho dev/test; khởi động lại thì AccessToken cũ hết hiệu lực. */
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

/**
 * Dựng signer AccessToken từ env.
 * - `ACCESS_TOKEN_KEYS`: mảng JSON các khoá riêng Ed25519 dạng JWK, mỗi khoá có `kid` riêng (sinh bằng `bun run keys:access-token`).
 * - `ACCESS_TOKEN_CURRENT_KID`: `kid` dùng để ký; các khoá khác chỉ để kiểm và công bố ở JWKS (xoay khoá).
 * Thiếu cả hai: dev/test dùng khoá tạm ({@link EddsaTokenSigner.ephemeral}); production ném lỗi (fail-closed).
 */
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
