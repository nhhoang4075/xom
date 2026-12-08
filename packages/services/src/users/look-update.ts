import type { LookCheckOptions, LookIssue } from "@xom/core/rules/look";
import { schema } from "@xom/db";
import type { Me, UpdateLookRequest } from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { checkUserLook } from "#src/users/look.ts";
import { toMe } from "#src/users/profile.ts";

const { users } = schema;

function lookRejected(issues: LookIssue[]): AppError {
  const details = {
    issues: issues.map((issue) => ({ path: `look.${issue.layer}`, message: issue.reason })),
  };
  return issues.every((issue) => issue.reason === "not_owned")
    ? new AppError("forbidden", "Bạn chưa sở hữu món đồ này.", details)
    : new AppError("validation_failed", "Diện mạo không hợp lệ.", details);
}

export async function updateMyLook(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  input: z.output<typeof UpdateLookRequest>,
  find?: LookCheckOptions["find"],
): Promise<Me> {
  const { look, issues } = await checkUserLook(deps, userId, input.look, find);
  if (issues.length > 0) throw lookRejected(issues);
  const [row] = await deps.db
    .update(users)
    .set({ look })
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .returning();
  if (!row) throw notFound("Không tìm thấy tài khoản.");
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "look.changed",
    v: 1,
    t: deps.clock.now().getTime(),
    spaceId: null,
    data: { userId, look },
  });
  return toMe(row);
}
