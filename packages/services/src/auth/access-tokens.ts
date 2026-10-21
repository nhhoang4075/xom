import type { AuthResult } from "@xom/protocol";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, unauthenticated } from "#src/shared/errors.ts";
import { addSeconds } from "#src/shared/time.ts";
import { getUserById, toMe, type UserRow } from "#src/users/profile.ts";

/** Hằng số: `aud` của AccessToken (spec/05 §2). Token khác do server ký (state OAuth, cursor) dùng `aud` khác nên không dùng làm AccessToken được. */
export const ACCESS_TOKEN_AUDIENCE = "xom";

/**
 * Ký AccessToken cho user: JWT EdDSA có đúng claim `sub` (userId), `iat`, `exp` (= `iat` + `accessTokenTtlSeconds`), `iss`, `aud: "xom"`, `kid` ở header; không chứa vai trò (spec/05 §2).
 * Trả token và thời điểm hết hạn dạng ISO.
 */
export async function issueAccessToken(
  deps: Pick<Deps, "clock" | "config" | "signer">,
  userId: string,
): Promise<{ accessToken: string; accessTokenExpiresAt: string }> {
  const ttl = deps.config.accessTokenTtlSeconds;
  return {
    accessToken: await deps.signer.sign(
      { sub: userId },
      { audience: ACCESS_TOKEN_AUDIENCE, ttlSeconds: ttl },
    ),
    accessTokenExpiresAt: addSeconds(deps.clock.now(), ttl).toISOString(),
  };
}

/**
 * Kiểm AccessToken (chữ ký theo `kid`, `iss`, `aud`, hạn) và trả `userId` nếu user còn tồn tại.
 * Hết hạn thì ném `token_expired` (client refresh rồi thử lại một lần, spec/05 §3); mọi trường hợp khác ném `unauthenticated`.
 */
export async function verifyAccessToken(deps: Pick<Deps, "db" | "signer">, token: string): Promise<string> {
  const r = await deps.signer.verify(token, ACCESS_TOKEN_AUDIENCE);
  if (!r.ok) {
    if (r.reason === "expired") throw new AppError("token_expired", "Phiên truy cập đã hết hạn.");
    throw unauthenticated();
  }
  const sub = r.claims.sub;
  if (typeof sub !== "string" || !(await getUserById(deps, sub))) throw unauthenticated();
  return sub;
}

/** Dựng `AuthResult` (AccessToken mới + hồ sơ `Me`) cho một user. */
export async function authResult(deps: Pick<Deps, "clock" | "config" | "signer">, user: UserRow) {
  return { ...(await issueAccessToken(deps, user.id)), user: toMe(user) } satisfies AuthResult;
}
