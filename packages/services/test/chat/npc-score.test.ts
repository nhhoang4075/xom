import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { createNpcHistory, readNpcFacts, readNpcScore, recordNpcQuiz, recordNpcScore } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf } = useServices("npc_score");

test("Only the latest completed game and totals survive daily expiry, including concurrent duplicate results", async () => {
  const { db } = deps;
  const userId = await makeUser(db);
  const spaceId = await makeSpace(db, userId);
  const first = Bun.randomUUIDv7();
  const second = Bun.randomUUIDv7();
  const record = (matchId: string, player: number, npc: number) =>
    recordNpcScore(db, spaceId, userId, matchId, player, npc, "may");
  const read = () => readNpcScore(db, spaceId, userId, "may");
  await record(first, 6, 5);
  await record(first, 7, 7);
  expect(await read()).toBeNull();
  await Promise.all(Array.from({ length: 8 }, () => record(first, 7, 5)));
  expect(await read()).toEqual({ playerScore: 7, npcScore: 5, wins: 1, losses: 0 });
  await record(second, 3, 7);
  await record(second, 3, 7);
  await createNpcHistory(db, "may", () => Date.now() + 86_400_000).expire();
  const score = { playerScore: 3, npcScore: 7, wins: 1, losses: 1 };
  expect(await read()).toEqual(score);
  expect(await db.select().from(schema.npcMemories).where(eq(schema.npcMemories.spaceId, spaceId))).toEqual([
    {
      spaceId,
      userId,
      npcKey: "may",
      kind: "game_stats",
      version: 1,
      data: { table_tennis: { ...score, lastMatchId: second } },
    },
  ]);
  expect(await db.select().from(schema.npcTurns).where(eq(schema.npcTurns.spaceId, spaceId))).toEqual([]);
});

test("NPC scores are private to a current member, space and NPC", async () => {
  const { db } = deps;
  const userId = await makeUser(db);
  const other = await makeUser(db);
  const spaceId = await makeSpace(db, userId);
  const otherSpace = await makeSpace(db, userId);
  await recordNpcScore(db, spaceId, userId, Bun.randomUUIDv7(), 7, 0, "may");
  expect(await readNpcScore(db, spaceId, userId, "other")).toBeNull();
  expect(await readNpcScore(db, otherSpace, userId, "may")).toBeNull();
  expect(await codeOf(readNpcScore(db, spaceId, other, "may"))).toBe("forbidden");
  await db.insert(schema.spaceMembers).values({ spaceId, userId: other, role: "member" });
  expect(await readNpcScore(db, spaceId, other, "may")).toBeNull();
});

test("A quiz preserves existing table tennis results when game statistics are combined", async () => {
  const { db } = deps;
  const userId = await makeUser(db);
  const spaceId = await makeSpace(db, userId);
  const data = { lastMatchId: Bun.randomUUIDv7(), playerScore: 7, npcScore: 3, wins: 2, losses: 1 };
  await db
    .insert(schema.npcMemories)
    .values({ spaceId, userId, npcKey: "may", kind: "table_tennis", version: 1, data });
  await recordNpcQuiz(db, spaceId, userId, "may", 4);
  await recordNpcQuiz(db, spaceId, userId, "may", 2);
  expect((await readNpcFacts(db, spaceId, userId, "may")).stats).toEqual({
    table_tennis: data,
    quiz: { gamesPlayed: 2, bestScore: 4, totalCorrect: 6 },
  });
});
