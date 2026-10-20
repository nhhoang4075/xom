import { revokeSession } from "#src/auth/refresh-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";

/** Đăng xuất: thu hồi họ token của cookie phiên nếu có. */
export async function logout(
  deps: Pick<Deps, "db" | "clock">,
  sessionToken: string | null | undefined,
): Promise<void> {
  if (sessionToken) await revokeSession(deps, sessionToken);
}
