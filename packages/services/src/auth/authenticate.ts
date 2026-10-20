import { verifyAccessToken } from "#src/auth/access-tokens.ts";
import { getSessionUserId } from "#src/auth/refresh-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";

/**
 * Xác định người gọi: thử Bearer AccessToken trước, rồi tới cookie phiên. Trả `userId` hoặc `null` nếu không có thông tin hợp lệ.
 */
export async function authenticate(
  deps: Pick<Deps, "db" | "clock" | "signer">,
  creds: { sessionToken?: string | null; bearer?: string | null },
): Promise<string | null> {
  if (creds.bearer) {
    const id = await verifyAccessToken(deps, creds.bearer);
    if (id) return id;
  }
  if (creds.sessionToken) return getSessionUserId(deps, creds.sessionToken);
  return null;
}
