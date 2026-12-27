import { getFurniture } from "@xom/core/catalog/items";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import {
  can,
  DAY_MS,
  MAX_OPEN_VOTES,
  minYesAtDeadline,
  requiresVote,
  spaceLevel,
  VOTE_DURATION_MS,
  voteOutcome,
  votesNeeded,
} from "@xom/core/rules";
import { type Db, schema, type Tx } from "@xom/db";
import type { PurchaseResult, Vote } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { and, count, desc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { lockWallets, walletIdOf } from "#src/economy/ledger.ts";
import { recordSpacePurchase } from "#src/economy/purchase.ts";
import { createSpacePurchase } from "#src/economy/space-purchase.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { items, itemPurchasePublications, spaceItems, spaceMembers, spaces, users, voteBallots, votes } =
  schema;

export const PASSED_VOTE_BUY_WINDOW_MS = 7 * DAY_MS;

export type VoteDeps = { db: Db; eventBus: EventBus; clock: Clock; ids: IdGenerator };

type VoteRow = typeof votes.$inferSelect;
type Member = { role: (typeof spaceMembers.$inferSelect)["role"]; joinedAccount: Date };

async function memberOf(tx: Tx, spaceId: string, userId: string): Promise<Member> {
  const [member] = await tx
    .select({ role: spaceMembers.role, joinedAccount: users.createdAt })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId), isNull(spaces.deletedAt)));
  if (!member) throw notFound("Vote not found.");
  return member;
}

const accountAgeDays = (createdAt: Date, now: number) => Math.floor((now - createdAt.getTime()) / DAY_MS);

async function lockFund(tx: Tx, spaceId: string) {
  await ensureWallet({ db: tx }, { spaceId }, "coin");
  const walletId = await walletIdOf(tx, { spaceId }, "coin");
  const wallet = (await lockWallets(tx, [walletId])).get(walletId);
  if (!wallet) throw new Error("Space fund disappeared during a vote.");
  return wallet;
}

async function lockVote(tx: Tx, voteId: string): Promise<VoteRow> {
  const [vote] = await tx.select().from(votes).where(eq(votes.id, voteId)).for("update");
  if (!vote) throw notFound("Vote not found.");
  return vote;
}

async function tally(tx: Tx, vote: VoteRow) {
  const ballots = await tx
    .select({ userId: voteBallots.userId, approve: voteBallots.approve, role: spaceMembers.role })
    .from(voteBallots)
    .leftJoin(
      spaceMembers,
      and(eq(spaceMembers.userId, voteBallots.userId), eq(spaceMembers.spaceId, vote.spaceId)),
    )
    .where(eq(voteBallots.voteId, vote.id))
    .then((rows) => rows.filter((row) => !row.approve || (row.role !== null && row.role !== "guest")));
  const yes = ballots.filter((ballot) => ballot.approve).length;
  return { ballots, yes, no: ballots.length - yes };
}

async function toVote(tx: Tx, vote: VoteRow, viewerId: string): Promise<Vote> {
  const [creator] = await tx.select().from(users).where(eq(users.id, vote.createdBy));
  if (!creator) throw new Error("The creator of a vote disappeared.");
  const { ballots, yes, no } = await tally(tx, vote);
  const mine = ballots.find((ballot) => ballot.userId === viewerId);
  return {
    voteId: vote.id,
    spaceId: vote.spaceId,
    itemKey: vote.itemKey,
    price: vote.price,
    placement: null,
    createdBy: toUserSummary(creator),
    reason: vote.reason,
    canVote: vote.status === "open" && vote.eligibleIds.includes(viewerId),
    bought: vote.spaceItemId !== null,
    state: vote.status as Vote["state"],
    yes,
    no,
    needed: vote.requiredYes,
    minYes: minYesAtDeadline(vote.eligibleIds.length),
    myBallot: mine ? (mine.approve ? "yes" : "no") : null,
    closesAt: vote.closesAt.toISOString(),
    createdAt: vote.createdAt.toISOString(),
  };
}

async function buyVoted(tx: Tx, vote: VoteRow, buyerId: string): Promise<boolean> {
  const wallet = await lockFund(tx, vote.spaceId);
  if (wallet.balance < vote.price) return false;
  const { entry, spaceItem } = await recordSpacePurchase(
    tx,
    wallet,
    {
      spaceId: vote.spaceId,
      itemKey: vote.itemKey,
      buyerId,
      idempotencyKey: `vote:${vote.id}`,
      voteId: vote.id,
    },
    vote.price,
  );
  await tx.insert(itemPurchasePublications).values({ ledgerEntryId: entry.id, buyerId });
  await tx.update(votes).set({ spaceItemId: spaceItem.id }).where(eq(votes.id, vote.id));
  return true;
}

async function settle(tx: Tx, vote: VoteRow, now: number): Promise<boolean> {
  if (vote.status !== "open") return false;
  const { yes, no } = await tally(tx, vote);
  const outcome = voteOutcome({
    eligible: vote.eligibleIds.length,
    yes,
    no,
    now,
    closesAt: vote.closesAt.getTime(),
  });
  if (outcome === "open") return false;
  const [closed] = await tx
    .update(votes)
    .set({ status: outcome, decidedAt: new Date(now) })
    .where(eq(votes.id, vote.id))
    .returning();
  if (!closed) throw new Error("The vote disappeared while closing.");
  if (outcome === "passed") await buyVoted(tx, closed, closed.createdBy);
  return true;
}

async function publishClosed(deps: VoteDeps, voteId: string) {
  const [vote] = await deps.db.select().from(votes).where(eq(votes.id, voteId));
  if (!vote || vote.status === "open") return;
  const event: BusEvent = {
    busEventId: deps.ids.uuid(),
    type: "vote.closed",
    v: 1,
    t: deps.clock.now().getTime(),
    spaceId: vote.spaceId,
    data: { voteId, state: vote.status as Vote["state"], purchaseId: null },
  };
  await deps.eventBus.publish(event);
}

export async function openVote(
  deps: VoteDeps,
  actorId: string,
  spaceId: string,
  input: { itemKey: string; reason?: string },
): Promise<Vote> {
  const now = deps.clock.now().getTime();
  const result = await deps.db.transaction(async (tx) => {
    const member = await memberOf(tx, spaceId, actorId);
    if (!can(member.role, "vote.create", { accountAgeDays: accountAgeDays(member.joinedAccount, now) })) {
      throw forbidden();
    }
    const wallet = await lockFund(tx, spaceId);

    const [item] = await tx.select().from(items).where(eq(items.itemKey, input.itemKey)).for("share");
    const definition = getFurniture(input.itemKey);
    if (
      item?.kind !== "furniture" ||
      item.price === null ||
      item.retiredAt ||
      !definition ||
      definition.retired ||
      !requiresVote(item.price)
    ) {
      throw notFound("This item is not open to a vote.");
    }

    const pending = await tx
      .select()
      .from(votes)
      .where(
        and(
          eq(votes.spaceId, spaceId),
          or(eq(votes.status, "open"), and(eq(votes.status, "passed"), isNull(votes.spaceItemId))),
        ),
      );
    const same = pending.find((vote) => vote.itemKey === item.itemKey);
    if (same) {
      if (same.status === "open" && same.createdBy === actorId) {
        return { vote: await toVote(tx, same, actorId), opened: false, closed: false };
      }
      throw new AppError("conflict", "A vote for this item is already running.", { reason: "vote_exists" });
    }
    if (pending.filter((vote) => vote.status === "open").length >= MAX_OPEN_VOTES) {
      throw new AppError("conflict", "Too many votes are open.", { reason: "too_many_votes" });
    }

    if (!input.reason) throw new AppError("validation_failed", "A reason is required.", { reason: "reason" });
    if (spaceLevel(wallet.lifetimeEarned).level < item.minSpaceLevel) {
      throw new AppError("level_required", "The space has not reached the required level.");
    }
    if (definition.limit.perSpace !== undefined) {
      const [owned] = await tx
        .select({ total: count() })
        .from(spaceItems)
        .where(and(eq(spaceItems.spaceId, spaceId), eq(spaceItems.itemKey, item.itemKey)));
      if ((owned?.total ?? 0) >= definition.limit.perSpace) {
        throw new AppError("slot_limit_reached", "The space already has the maximum number of this item.", {
          reason: "limit_space",
        });
      }
    }

    const members = await tx
      .select({ userId: spaceMembers.userId, role: spaceMembers.role, createdAt: users.createdAt })
      .from(spaceMembers)
      .innerJoin(users, eq(users.id, spaceMembers.userId))
      .where(
        and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.role, ["owner", "admin", "member"])),
      );
    const eligibleIds = members
      .filter((other) =>
        can(other.role, "vote.cast", { accountAgeDays: accountAgeDays(other.createdAt, now) }),
      )
      .map((other) => other.userId);

    const [vote] = await tx
      .insert(votes)
      .values({
        spaceId,
        itemKey: item.itemKey,
        price: item.price,
        createdBy: actorId,
        reason: input.reason,
        eligibleIds,
        requiredYes: votesNeeded(eligibleIds.length),
        closesAt: new Date(now + VOTE_DURATION_MS),
      })
      .returning();
    if (!vote) throw new Error("Vote insert returned nothing.");
    await tx.insert(voteBallots).values({ voteId: vote.id, userId: actorId, approve: true });
    const closed = await settle(tx, vote, now);
    return { vote: await toVote(tx, await lockVote(tx, vote.id), actorId), opened: true, closed };
  });

  if (result.opened) {
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "vote.opened",
      v: 1,
      t: now,
      spaceId,
      data: {
        voteId: result.vote.voteId,
        itemKey: result.vote.itemKey,
        price: result.vote.price,
        createdBy: actorId,
        closesAt: Date.parse(result.vote.closesAt),
      },
    });
  }
  if (result.closed) await publishClosed(deps, result.vote.voteId);
  return result.vote;
}

export async function castBallot(
  deps: VoteDeps,
  actorId: string,
  voteId: string,
  ballot: "yes" | "no",
): Promise<Vote> {
  const now = deps.clock.now().getTime();
  const result = await deps.db.transaction(async (tx) => {
    const vote = await lockVote(tx, voteId);
    const member = await memberOf(tx, vote.spaceId, actorId);
    if (
      !can(member.role, "vote.cast", { accountAgeDays: accountAgeDays(member.joinedAccount, now) }) ||
      !vote.eligibleIds.includes(actorId)
    ) {
      throw forbidden();
    }
    if (vote.status !== "open" || now >= vote.closesAt.getTime()) {
      throw new AppError("conflict", "This vote has closed.", { reason: "vote_closed" });
    }
    const approve = ballot === "yes";
    await tx
      .insert(voteBallots)
      .values({ voteId, userId: actorId, approve })
      .onConflictDoUpdate({ target: [voteBallots.voteId, voteBallots.userId], set: { approve } });
    const closed = await settle(tx, vote, now);
    return { vote: await toVote(tx, await lockVote(tx, voteId), actorId), closed };
  });
  if (result.closed) await publishClosed(deps, voteId);
  return result.vote;
}

export async function getVote({ db }: Pick<VoteDeps, "db">, actorId: string, voteId: string): Promise<Vote> {
  return db.transaction(async (tx) => {
    const [vote] = await tx.select().from(votes).where(eq(votes.id, voteId));
    if (!vote) throw notFound("Vote not found.");
    const member = await memberOf(tx, vote.spaceId, actorId);
    if (member.role === "guest") throw forbidden();
    return toVote(tx, vote, actorId);
  });
}

export async function listVotes(
  { db }: Pick<VoteDeps, "db">,
  actorId: string,
  spaceId: string,
  query: { state?: Vote["state"]; limit?: number },
): Promise<{ items: Vote[]; nextCursor: null }> {
  return db.transaction(async (tx) => {
    const member = await memberOf(tx, spaceId, actorId);
    if (member.role === "guest") throw forbidden();
    const rows = await tx
      .select()
      .from(votes)
      .where(and(eq(votes.spaceId, spaceId), query.state ? eq(votes.status, query.state) : undefined))
      .orderBy(desc(votes.createdAt), desc(votes.id))
      .limit(query.limit ?? 20);
    const found: Vote[] = [];
    for (const vote of rows) found.push(await toVote(tx, vote, actorId));
    return { items: found, nextCursor: null };
  });
}

export async function cancelVote(deps: VoteDeps, actorId: string, voteId: string): Promise<void> {
  await deps.db.transaction(async (tx) => {
    const vote = await lockVote(tx, voteId);
    const member = await memberOf(tx, vote.spaceId, actorId);
    if (vote.createdBy !== actorId && member.role !== "owner" && member.role !== "admin") throw forbidden();
    if (vote.status !== "open") {
      throw new AppError("conflict", "This vote has closed.", { reason: "vote_closed" });
    }
    await tx
      .update(votes)
      .set({ status: "cancelled", decidedAt: new Date(deps.clock.now().getTime()) })
      .where(eq(votes.id, voteId));
  });
  await publishClosed(deps, voteId);
}

export async function buyPassedVote(
  tx: Tx,
  actorId: string,
  spaceId: string,
  itemKey: string,
  now: number,
): Promise<Vote | null> {
  const [vote] = await tx
    .select()
    .from(votes)
    .where(
      and(
        eq(votes.spaceId, spaceId),
        eq(votes.itemKey, itemKey),
        eq(votes.status, "passed"),
        isNull(votes.spaceItemId),
      ),
    )
    .for("update");
  if (!vote || !vote.decidedAt || now - vote.decidedAt.getTime() >= PASSED_VOTE_BUY_WINDOW_MS) return null;
  const member = await memberOf(tx, spaceId, actorId);
  if (!can(member.role, "fund.purchase", { price: 0 })) throw forbidden();
  if (!(await buyVoted(tx, vote, actorId))) {
    throw new AppError("insufficient_funds", "The fund does not have enough Xu.", { required: vote.price });
  }
  return toVote(tx, await lockVote(tx, vote.id), actorId);
}

export async function closeDueVotes(deps: VoteDeps): Promise<number> {
  const now = deps.clock.now().getTime();
  const due = await deps.db
    .select({ id: votes.id })
    .from(votes)
    .where(and(eq(votes.status, "open"), lte(votes.closesAt, new Date(now))))
    .limit(100);
  for (const { id } of due) {
    const closed = await deps.db.transaction(async (tx) => settle(tx, await lockVote(tx, id), now));
    if (closed) await publishClosed(deps, id);
  }
  await deps.db
    .update(votes)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(votes.status, "passed"),
        isNull(votes.spaceItemId),
        lte(votes.decidedAt, new Date(now - PASSED_VOTE_BUY_WINDOW_MS)),
      ),
    );
  return due.length;
}

export async function purchaseForSpace(
  deps: VoteDeps,
  actorId: string,
  spaceId: string,
  idempotencyKey: string,
  input: {
    itemKey: string;
    reason?: string;
    placement?: Parameters<typeof createSpacePurchase>[4]["placement"];
  },
): Promise<PurchaseResult> {
  if (idempotencyKey.length < 8 || idempotencyKey.length > 64) {
    throw new AppError("idempotency_key_missing", "An Idempotency-Key of 8 to 64 characters is required.");
  }
  const [item] = await deps.db.select().from(items).where(eq(items.itemKey, input.itemKey));
  if (item?.price === null || item?.price === undefined || !requiresVote(item.price)) {
    return createSpacePurchase(deps, actorId, spaceId, idempotencyKey, input);
  }
  const bought = await deps.db.transaction((tx) =>
    buyPassedVote(tx, actorId, spaceId, input.itemKey, deps.clock.now().getTime()),
  );
  const vote = bought ?? (await openVote(deps, actorId, spaceId, input));
  return { outcome: "vote_required", vote };
}
