import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import { createNpcHistory, npcReaction } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf } = useServices("npc_history");
const { npcTurns, spaceMembers, spaces } = schema;

async function fixture() {
  const userId = await makeUser(deps.db);
  const spaceId = await makeSpace(deps.db, userId);
  return { userId, spaceId };
}

test("NPC history survives a restart and stays private to a current member and space", async () => {
  const { spaceId, userId } = await fixture();
  const otherSpace = await makeSpace(deps.db, userId);
  const member = await makeUser(deps.db);
  const guest = await makeUser(deps.db);
  await deps.db.insert(spaceMembers).values([
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);
  const store = createNpcHistory(deps.db, "may");
  const session = await store.open(spaceId, member);
  expect(await session.reserve()).toBe(true);
  expect((await session.snapshot()).history).toEqual([]);
  const saved = await session.finish("question", "reply");
  if (!saved) throw new Error("Missing completed turn");
  expect(saved).toMatchObject({
    remaining: 19,
    history: [
      { role: "user", content: "question" },
      { role: "assistant", content: "reply" },
    ],
  });
  expect(await session.finish("duplicate", "reply")).toBeUndefined();
  await session.release();
  const separateNpc = await createNpcHistory(deps.db, "other").open(spaceId, member);
  expect(await separateNpc.snapshot()).toMatchObject({ history: [], remaining: 19 });
  const restarted = createNpcHistory(deps.db, "may");
  expect(await (await restarted.open(spaceId, member)).snapshot()).toEqual(saved);
  expect(await (await restarted.open(spaceId, userId)).snapshot()).toMatchObject({
    history: [],
    remaining: 20,
  });
  expect(await codeOf(store.open(spaceId, guest))).toBe("forbidden");
  expect(await codeOf(store.open(otherSpace, member))).toBe("forbidden");
  await deps.db.insert(spaceMembers).values({ spaceId: otherSpace, userId: member, role: "member" });
  expect(await (await restarted.open(otherSpace, member)).snapshot()).toMatchObject({
    history: [],
    remaining: 20,
  });
  await deps.db
    .delete(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, member)));
  expect(await codeOf(session.snapshot())).toBe("forbidden");
  expect(await codeOf(session.reserve())).toBe("forbidden");
});

test("concurrent reservations across instances cannot exceed twenty per member or two hundred per space", async () => {
  const { spaceId, userId } = await fixture();
  const members = await Promise.all(Array.from({ length: 10 }, () => makeUser(deps.db)));
  await deps.db
    .insert(spaceMembers)
    .values(members.map((id) => ({ spaceId, userId: id, role: "member" as const })));
  const clock = () => Date.parse("2026-04-17T10:00:00Z");
  const reserve = async (id: string) => {
    const session = await createNpcHistory(deps.db, "may", clock).open(spaceId, id);
    return (await session.reserve()) ? session : null;
  };
  const own = await Promise.all(Array.from({ length: 24 }, () => reserve(userId)));
  expect(own.filter(Boolean)).toHaveLength(20);
  const others = await Promise.all(members.flatMap((id) => Array.from({ length: 20 }, () => reserve(id))));
  expect(others.filter(Boolean)).toHaveLength(180);
  const released = own.find(Boolean);
  if (!released) throw new Error("Missing reservation");
  await Promise.all([released.release(), released.release()]);
  const retries = await Promise.all(Array.from({ length: 4 }, () => reserve(userId)));
  expect(retries.filter(Boolean)).toHaveLength(1);
  expect(await released.finish("late", "answer")).toBeUndefined();
  const separate = await makeSpace(deps.db, userId);
  expect(await (await createNpcHistory(deps.db, "may", clock).open(separate, userId)).reserve()).toBe(true);
});

test("abandoned reservations expire without letting late model replies enter history", async () => {
  const { spaceId, userId } = await fixture();
  let now = Date.parse("2026-01-01T08:00:00Z");
  const store = createNpcHistory(deps.db, "may", () => now);
  const old = await store.open(spaceId, userId);
  await old.reserve();
  now += 120_000;
  expect(await old.finish("late", "answer")).toBeUndefined();
  expect((await old.snapshot()).remaining).toBe(20);
  await store.expire();
  expect(await deps.db.select().from(npcTurns).where(eq(npcTurns.spaceId, spaceId))).toHaveLength(0);
});

test("midnight resets pending and finished turns and follows a scheduled time zone change across DST", async () => {
  const { spaceId, userId } = await fixture();
  const change = Date.parse("2026-03-07T17:00:00Z");
  let now = change - 1000;
  await deps.db
    .update(spaces)
    .set({
      timezone: "Asia/Ho_Chi_Minh",
      pendingTimezone: "America/New_York",
      timezoneEffectiveAt: new Date(change),
      timezoneChangedAt: new Date(change - 3600_000),
    })
    .where(eq(spaces.id, spaceId));
  const store = createNpcHistory(deps.db, "may", () => now);
  const before = await store.open(spaceId, userId);
  await before.reserve();
  expect(await before.finish("first", "answer")).toMatchObject({ resetAt: change, remaining: 19 });
  await before.reserve();
  now = change;
  expect(before.current()).toBe(false);
  expect(await before.reserve()).toBe(false);
  expect(await before.finish("second", "late")).toBeUndefined();
  expect((await before.snapshot()).history).toHaveLength(0);
  const midnight = Date.parse("2026-03-08T05:00:00Z");
  expect(await (await store.open(spaceId, userId)).snapshot()).toEqual({
    history: [],
    remaining: 20,
    resetAt: midnight,
  });
  await store.expire();
  expect(await deps.db.select().from(npcTurns).where(eq(npcTurns.spaceId, spaceId))).toHaveLength(0);
  now = midnight;
  const next = await store.open(spaceId, userId);
  expect((await next.snapshot()).resetAt).toBe(Date.parse("2026-03-09T04:00:00Z"));
});

test("NPC history shows a match result and Mây's reaction without using a turn", async () => {
  const { spaceId, userId } = await fixture();
  const store = createNpcHistory(deps.db, "may");
  const session = await store.open(spaceId, userId);
  expect(await session.reserve()).toBe(true);
  await session.finish("lịch sử đối đầu", "chưa chơi lần nào");
  await store.record(spaceId, userId, { kind: "table_tennis_result", playerScore: 7, npcScore: 6 }, () => 0);
  await Bun.sleep(5);
  expect(await session.reserve()).toBe(true);
  const saved = await session.finish("tỷ số", "cậu thắng");
  expect(saved?.remaining).toBe(18);
  expect(saved?.history.map((line) => line.role)).toEqual([
    "user",
    "assistant",
    "event",
    "assistant",
    "user",
    "assistant",
  ]);
  expect(saved?.history[2]?.content).toBe("Vừa chơi bóng bàn · 7–6, cậu thắng");
  expect(saved?.history[3]?.content).toBe("Sát nút quá! Cậu đánh hay thật, ván sau tớ phải gỡ lại mới được.");
  await store.record(spaceId, userId, { kind: "table_tennis_result", playerScore: 3, npcScore: 7 });
  const after = await session.snapshot();
  expect(after.history.at(-2)?.content).toBe("Vừa chơi bóng bàn · 3–7, Mây thắng");
  expect(after.remaining).toBe(18);
});

test("NPC reactions depend on who won and by how much", () => {
  const result = (playerScore: number, npcScore: number) => ({
    kind: "table_tennis_result" as const,
    playerScore,
    npcScore,
  });
  expect(npcReaction(result(7, 5), () => 0)).toContain("Sát nút");
  expect(npcReaction(result(7, 2), () => 0)).toContain("Chịu thua");
  expect(npcReaction(result(5, 7), () => 0)).toContain("Suýt nữa");
  expect(npcReaction(result(1, 7), () => 0)).toContain("tớ may");
});
