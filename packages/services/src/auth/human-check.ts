import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";

export async function assertHuman(deps: Pick<Deps, "humanCheck">, token: unknown): Promise<void> {
  if (typeof token !== "string" || !(await deps.humanCheck.verify(token)))
    throw new AppError("human_check_failed", "Không xác minh được bạn là người. Hãy thử lại.");
}
