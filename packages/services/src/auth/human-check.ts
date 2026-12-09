import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";

export async function assertHuman(deps: Pick<Deps, "humanCheck">, token: unknown): Promise<void> {
  if (typeof token !== "string")
    throw new AppError("human_check_failed", "Không xác minh được bạn là người. Hãy thử lại.");
  let human: boolean;
  try {
    human = await deps.humanCheck.verify(token);
  } catch {
    throw new AppError("unavailable", "Dịch vụ xác minh người dùng không phản hồi. Hãy thử lại sau.");
  }
  if (!human) throw new AppError("human_check_failed", "Không xác minh được bạn là người. Hãy thử lại.");
}
