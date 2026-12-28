import { rankTableTennis } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { TableTennisStandings } from "@xom/protocol";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { lookOf } from "#src/users/look.ts";
import { toUserSummary } from "#src/users/profile.ts";
import { currentMembers } from "./members.ts";

const { tableTennisResults, users } = schema;

export async function recordTableTennisResult(
  deps: Pick<Deps, "db">,
  result: typeof tableTennisResults.$inferInsert,
): Promise<void> {
  await deps.db.insert(tableTennisResults).values(result).onConflictDoNothing();
}

export async function listTableTennisStandings(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
): Promise<TableTennisStandings> {
  await requireMember(deps, spaceId, actorId);
  const results = await deps.db
    .select({ winnerId: tableTennisResults.winnerId, loserId: tableTennisResults.loserId })
    .from(tableTennisResults)
    .where(eq(tableTennisResults.spaceId, spaceId));
  const ranked = rankTableTennis(results);
  if (!ranked.length) return { items: [] };
  const ids = ranked.map((record) => record.userId);
  const [members, rows] = await Promise.all([
    currentMembers(deps, spaceId, ids),
    deps.db
      .select()
      .from(users)
      .where(and(inArray(users.id, ids), isNull(users.deletedAt))),
  ]);
  const byId = new Map(rows.map((user) => [user.id, user]));
  return {
    items: ranked.flatMap(({ userId, wins, losses }) => {
      const user = byId.get(userId);
      return user && members.has(userId)
        ? [{ user: toUserSummary(user), look: lookOf(userId, user.look), wins, losses }]
        : [];
    }),
  };
}
