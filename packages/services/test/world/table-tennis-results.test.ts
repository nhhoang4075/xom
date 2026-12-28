import { expect, test } from "bun:test";
import { listTableTennisStandings, recordTableTennisResult } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock } = useServices("world_table_tennis_results");

const join = (spaceId: string, userId: string) =>
  deps.db.insert(schema.spaceMembers).values({ spaceId, userId });

test("standings count saved matches once and list only members", async () => {
  const owner = await makeUser(deps.db, "owner");
  const rival = await makeUser(deps.db, "rival");
  const gone = await makeUser(deps.db, "gone");
  const spaceId = await makeSpace(deps.db, owner);
  await join(spaceId, rival);
  const result = (winnerId: string, loserId: string) => ({
    id: Bun.randomUUIDv7(),
    spaceId,
    winnerId,
    loserId,
    winnerScore: 7,
    loserScore: 3,
    finishedAt: clock.now(),
  });
  const first = result(rival, owner);
  await recordTableTennisResult(deps, first);
  await recordTableTennisResult(deps, first);
  await recordTableTennisResult(deps, result(gone, owner));

  const { items } = await listTableTennisStandings(deps, owner, spaceId);
  expect(items.map(({ user, wins, losses }) => [user.userId, wins, losses])).toEqual([
    [rival, 1, 0],
    [owner, 0, 2],
  ]);
  await expect(listTableTennisStandings(deps, gone, spaceId)).rejects.toThrow();
});
