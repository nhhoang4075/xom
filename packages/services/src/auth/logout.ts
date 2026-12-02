import { revokeSession } from "#src/auth/refresh-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";

export async function logout(
  deps: Pick<Deps, "db" | "clock">,
  sessionToken: string | null | undefined,
): Promise<void> {
  if (sessionToken) await revokeSession(deps, sessionToken);
}
