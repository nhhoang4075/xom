import type { AuthResult } from "@xom/protocol";
import type { Deps } from "#src/shared/deps.ts";
import { addSeconds } from "#src/shared/time.ts";
import { getUserById, toMe, type UserRow } from "#src/users/profile.ts";

/**
 * Ký AccessToken (HMAC, hạn `accessTokenTtlSeconds`) cho user; trả token và thời điểm hết hạn dạng ISO.
 */
export async function issueAccessToken(
  deps: Pick<Deps, "clock" | "config" | "signer">,
  userId: string,
): Promise<{ accessToken: string; accessTokenExpiresAt: string }> {
  const ttl = deps.config.accessTokenTtlSeconds;
  return {
    accessToken: await deps.signer.sign({ k: "access", sub: userId }, ttl),
    accessTokenExpiresAt: addSeconds(deps.clock.now(), ttl).toISOString(),
  };
}

/**
 * Kiểm AccessToken: trả `userId` nếu chữ ký và hạn đúng, loại token là `access` và user còn tồn tại; không thì `null`.
 */
export async function verifyAccessToken(
  deps: Pick<Deps, "db" | "signer">,
  token: string,
): Promise<string | null> {
  const p = await deps.signer.verify(token);
  if (!p || p.k !== "access" || typeof p.sub !== "string") return null;
  return (await getUserById(deps, p.sub)) ? p.sub : null;
}

/** Dựng `AuthResult` (AccessToken mới + hồ sơ `Me`) cho một user. */
export async function authResult(deps: Pick<Deps, "clock" | "config" | "signer">, user: UserRow) {
  return { ...(await issueAccessToken(deps, user.id)), user: toMe(user) } satisfies AuthResult;
}
