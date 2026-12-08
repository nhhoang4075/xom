import type { AuthResult } from "@xom/protocol";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, unauthenticated } from "#src/shared/errors.ts";
import { addSeconds } from "#src/shared/time.ts";
import { getUserById, toMe, type UserRow } from "#src/users/profile.ts";

export const ACCESS_TOKEN_AUDIENCE = "xom";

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

export async function verifyAccessToken(
  deps: Pick<Deps, "db"> & { signer: Pick<Deps["signer"], "verify"> },
  token: string,
): Promise<string> {
  const r = await deps.signer.verify(token, ACCESS_TOKEN_AUDIENCE);
  if (!r.ok) {
    if (r.reason === "expired") throw new AppError("token_expired", "Phiên truy cập đã hết hạn.");
    throw unauthenticated();
  }
  const sub = r.claims.sub;
  if (typeof sub !== "string" || !(await getUserById(deps, sub))) throw unauthenticated();
  return sub;
}

export async function authResult(deps: Pick<Deps, "clock" | "config" | "signer">, user: UserRow) {
  return { ...(await issueAccessToken(deps, user.id)), user: toMe(user) } satisfies AuthResult;
}
