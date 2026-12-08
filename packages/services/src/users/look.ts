import { checkLook, defaultLook, type LookCheck, type LookCheckOptions } from "@xom/core/rules/look";
import { schema } from "@xom/db";
import { Look } from "@xom/protocol";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";

const { userItems, users } = schema;

function partOr<S extends z.ZodType>(part: S, value: unknown, fallback: z.output<S>): z.output<S> {
  const parsed = part.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

export function lookOf(userId: string, stored: unknown): Look {
  const base = defaultLook(userId);
  const saved = typeof stored === "object" && stored !== null ? (stored as Record<string, unknown>) : {};
  const assembled: Look = {
    body: partOr(Look.shape.body, saved.body, base.body),
    outfit: partOr(Look.shape.outfit, saved.outfit, base.outfit),
    hair: partOr(Look.shape.hair, saved.hair, base.hair),
  };
  return checkLook(assembled, userId).look;
}

export async function loadUserLook(deps: Pick<Deps, "db">, userId: string): Promise<Look | null> {
  const [u] = await deps.db
    .select({ look: users.look, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u && !u.deletedAt ? lookOf(userId, u.look) : null;
}

export async function checkUserLook(
  deps: Pick<Deps, "db">,
  userId: string,
  look: Look,
  find?: LookCheckOptions["find"],
): Promise<LookCheck> {
  const rows = await deps.db
    .select({ itemKey: userItems.itemKey })
    .from(userItems)
    .where(eq(userItems.userId, userId));
  return checkLook(look, userId, { owned: new Set(rows.map((row) => row.itemKey)), find });
}
