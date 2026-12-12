import { spaceLevel } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import { and, eq, inArray, isNotNull } from "drizzle-orm";

const { wallets } = schema;

export async function readSpaceLevel({ db }: { db: DbOrTx }, spaceId: string) {
  return (await readSpaceLevels({ db }, [spaceId])).get(spaceId) ?? 1;
}

export async function readSpaceLevels({ db }: { db: DbOrTx }, spaceIds: string[]) {
  if (spaceIds.length === 0) return new Map<string, ReturnType<typeof spaceLevel>["level"]>();
  const funds = await db
    .select({ spaceId: wallets.spaceId, totalContributed: wallets.lifetimeEarned })
    .from(wallets)
    .where(and(inArray(wallets.spaceId, spaceIds), eq(wallets.currency, "coin"), isNotNull(wallets.spaceId)));
  return new Map(
    funds.flatMap(({ spaceId, totalContributed }) =>
      spaceId === null ? [] : [[spaceId, spaceLevel(totalContributed).level] as const],
    ),
  );
}
