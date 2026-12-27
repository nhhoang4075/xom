import { expect, test } from "bun:test";
import { MemoryEventBus } from "@xom/adapters";
import { VOTE_DURATION_MS } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import {
  adjustWallet,
  cancelVote,
  castBallot,
  closeDueVotes,
  createSpace,
  getFund,
  listVotes,
  purchaseForSpace,
} from "#src/index.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock } = useServices("vote");
const { items, spaceItems, spaceMembers, users } = schema;
const ITEM = "easel";

async function oldUser(handle: string, days = 30) {
  const userId = await makeUser(deps.db, handle);
  await deps.db
    .update(users)
    .set({ createdAt: new Date(clock.now().getTime() - days * 86_400_000) })
    .where(eq(users.id, userId));
  return userId;
}

async function town(handle: string, members: number, coins = 1000) {
  await deps.db.update(items).set({ price: 600 }).where(eq(items.itemKey, ITEM));
  const owner = await oldUser(`${handle}_owner`);
  const { spaceId } = await createSpace(deps, owner, {
    name: "Vote Town",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const others: string[] = [];
  for (let i = 0; i < members; i++) {
    const userId = await oldUser(`${handle}_${i}`);
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role: "member" });
    others.push(userId);
  }
  if (coins > 0) await fund(spaceId, coins, "start");
  const eventBus = new MemoryEventBus();
  const events: BusEvent[] = [];
  await eventBus.subscribe({ group: "vote", consumer: "test" }, async (event) => {
    events.push(event);
  });
  return {
    owner,
    others,
    spaceId,
    events,
    vote: { db: deps.db, clock: deps.clock, ids: deps.ids, eventBus },
  };
}

const fund = (spaceId: string, delta: number, key: string) =>
  adjustWallet(deps, {
    owner: { spaceId },
    currency: "coin",
    delta,
    idempotencyKey: `vote-${key}:${spaceId}`,
  });

const owned = (spaceId: string) =>
  deps.db
    .select()
    .from(spaceItems)
    .where(and(eq(spaceItems.spaceId, spaceId), eq(spaceItems.itemKey, ITEM)));

async function open(t: Awaited<ReturnType<typeof town>>, actor: string) {
  const result = await purchaseForSpace(t.vote, actor, t.spaceId, "vote-open-key", {
    itemKey: ITEM,
    reason: "Để vẽ khi họp",
  });
  if (result.outcome !== "vote_required") throw new Error("expected a vote");
  return result.vote;
}

test("enough yes ballots pass the vote and buy the item into storage", async () => {
  const t = await town("pass", 3);
  const [first, second] = t.others as [string, string];
  const vote = await open(t, first);
  expect(vote).toMatchObject({ state: "open", yes: 1, no: 0, needed: 3, price: 600, myBallot: "yes" });
  expect((await castBallot(t.vote, second, vote.voteId, "yes")).state).toBe("open");
  const done = await castBallot(t.vote, t.owner, vote.voteId, "yes");
  expect(done).toMatchObject({ state: "passed", bought: true });
  expect((await owned(t.spaceId)).map((row) => row.storedAt !== null)).toEqual([true]);
  expect((await getFund(deps, t.owner, t.spaceId)).balance).toBe(400);
  expect(t.events.map((event) => event.type)).toEqual(["vote.opened", "vote.closed"]);
});

test("a vote needs a reason, one per item, and can be cancelled only by its creator or staff", async () => {
  const t = await town("rules", 3);
  const [first, second] = t.others as [string, string];
  await expect(
    purchaseForSpace(t.vote, first, t.spaceId, "vote-open-key", { itemKey: ITEM }),
  ).rejects.toMatchObject({ code: "validation_failed" });
  const vote = await open(t, first);
  expect((await open(t, first)).voteId).toBe(vote.voteId);
  await expect(open(t, second)).rejects.toMatchObject({ code: "conflict" });
  await expect(cancelVote(t.vote, second, vote.voteId)).rejects.toMatchObject({ code: "forbidden" });
  await cancelVote(t.vote, t.owner, vote.voteId);
  const listed = await listVotes({ db: deps.db }, second, t.spaceId, {});
  expect(listed.items.map((item) => item.state)).toEqual(["cancelled"]);
});

test("a new account cannot open a vote or take part in one", async () => {
  const t = await town("young", 2);
  const young = await oldUser("young_new", 1);
  await deps.db.insert(spaceMembers).values({ spaceId: t.spaceId, userId: young, role: "member" });
  await expect(open(t, young)).rejects.toMatchObject({ code: "forbidden" });
  const vote = await open(t, t.owner);
  await expect(castBallot(t.vote, young, vote.voteId, "yes")).rejects.toMatchObject({ code: "forbidden" });
});

test("a vote without enough ballots expires at the deadline", async () => {
  const t = await town("expire", 5);
  const vote = await open(t, t.owner);
  clock.advance(VOTE_DURATION_MS);
  await closeDueVotes(t.vote);
  const [closed] = (await listVotes({ db: deps.db }, t.owner, t.spaceId, {})).items;
  expect(closed).toMatchObject({ voteId: vote.voteId, state: "expired", bought: false });
  expect(await owned(t.spaceId)).toHaveLength(0);
});

test("a passed vote with a short fund is bought later by staff at the voted price", async () => {
  const t = await town("short", 0, 100);
  const vote = await open(t, t.owner);
  expect(vote).toMatchObject({ state: "passed", bought: false });
  await expect(open(t, t.owner)).rejects.toMatchObject({ code: "insufficient_funds" });
  await fund(t.spaceId, 900, "more");
  await deps.db.update(items).set({ price: 900 }).where(eq(items.itemKey, ITEM));
  expect(await open(t, t.owner)).toMatchObject({ voteId: vote.voteId, bought: true });
  expect((await getFund(deps, t.owner, t.spaceId)).balance).toBe(400);
});

test("a yes ballot from someone who left no longer counts but a no ballot still does", async () => {
  const t = await town("left", 4);
  const [first, second, third] = t.others as [string, string, string];
  const vote = await open(t, first);
  await castBallot(t.vote, second, vote.voteId, "yes");
  await castBallot(t.vote, third, vote.voteId, "no");
  for (const userId of [second, third]) {
    await deps.db
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, t.spaceId), eq(spaceMembers.userId, userId)));
  }
  const [after] = (await listVotes({ db: deps.db }, t.owner, t.spaceId, {})).items;
  expect(after).toMatchObject({ state: "open", yes: 1, no: 1 });
});
