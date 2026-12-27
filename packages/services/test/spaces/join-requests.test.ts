import { describe, expect, test } from "bun:test";
import { endpointById, type JoinRequestState } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import {
  AppError,
  acceptInvite,
  cancelJoinRequest,
  createInvite,
  createJoinRequest,
  createSpace,
  getMyJoinRequest,
  getRole,
  joinSpace,
  listJoinRequests,
  resolveJoinRequest,
  updateSpace,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, signUp, codeOf } = useServices("join_requests");
const { joinRequests, spaceBans, spaceMembers, spaces } = schema;
const HOUR = 60 * 60 * 1000;
const query = (value: unknown = {}) => endpointById("listJoinRequests").query.parse(value);
const logger = { warn: () => {} };

async function newUser(label: string) {
  return (await signUp(label)).user.id;
}

async function fixture() {
  const [owner, admin, member, guest, asker] = [
    await newUser("owner"),
    await newUser("admin"),
    await newUser("member"),
    await newUser("guest"),
    await newUser("asker"),
  ];
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm duyệt",
    templateKey: "team_office",
    visibility: "public",
    description: "",
  });
  await deps.db.insert(spaceMembers).values([
    { spaceId, userId: admin, role: "admin" },
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);
  await deps.db.update(spaces).set({ joinPolicy: "approval" }).where(eq(spaces.id, spaceId));
  const events: BusEvent[] = [];
  const run = {
    ...deps,
    logger,
    eventBus: {
      subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
      publish: async (event: BusEvent) => void events.push(event),
    },
  };
  return { owner, admin, member, guest, asker, spaceId, events, run };
}

async function fillTo(spaceId: string, total: number) {
  const current = await deps.db.select().from(spaceMembers).where(eq(spaceMembers.spaceId, spaceId));
  const users = Array.from({ length: total - current.length }, () => {
    const id = deps.ids.uuid();
    return {
      id,
      handle: `u_${id.replaceAll("-", "").slice(-24)}`,
      email: `${id}@test.vn`,
      displayName: "Thành viên",
    };
  });
  await deps.db.insert(schema.users).values(users);
  await deps.db
    .insert(spaceMembers)
    .values(users.map((user) => ({ spaceId, userId: user.id, role: "guest" as const })));
}

const stateOf = async (joinRequestId: string): Promise<JoinRequestState | undefined> =>
  (await deps.db.select().from(joinRequests).where(eq(joinRequests.id, joinRequestId)))[0]?.state;

describe("F-ADM-03 createJoinRequest", () => {
  test("a repeat while pending returns the same request and publishes once, also when sent together", async () => {
    const f = await fixture();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => createJoinRequest(f.run, f.asker, f.spaceId)),
    );
    expect(new Set(results.map((request) => request.joinRequestId)).size).toBe(1);
    expect(results[0]).toMatchObject({
      spaceId: f.spaceId,
      state: "pending",
      resolvedAt: null,
      resolvedBy: null,
      user: { userId: f.asker },
    });
    expect(f.events).toMatchObject([
      {
        type: "join.requested",
        spaceId: f.spaceId,
        data: { joinRequestId: results[0]?.joinRequestId ?? "", userId: f.asker },
      },
    ]);
  });

  test("visibility, policy, role and ban decide who may ask", async () => {
    const f = await fixture();
    for (const member of [f.owner, f.admin, f.member, f.guest])
      expect(await codeOf(createJoinRequest(f.run, member, f.spaceId))).toBe("conflict");

    const banned = await newUser("banned");
    await deps.db.insert(spaceBans).values({ spaceId: f.spaceId, userId: banned, bannedBy: f.owner });
    expect(await codeOf(createJoinRequest(f.run, banned, f.spaceId))).toBe("forbidden");

    const set = (values: Partial<typeof spaces.$inferInsert>) =>
      deps.db.update(spaces).set(values).where(eq(spaces.id, f.spaceId));
    await set({ joinPolicy: "open" });
    expect(await codeOf(createJoinRequest(f.run, f.asker, f.spaceId))).toBe("conflict");
    await set({ joinPolicy: "approval", visibility: "private" });
    expect(await codeOf(createJoinRequest(f.run, f.asker, f.spaceId))).toBe("not_found");
    await set({ visibility: "unlisted" });
    expect(await codeOf(createJoinRequest(f.run, f.asker, f.spaceId))).toBe("no error");
    await set({ deletedAt: deps.clock.now() });
    expect(await codeOf(createJoinRequest(f.run, f.asker, f.spaceId))).toBe("not_found");
    expect(await codeOf(createJoinRequest(f.run, f.asker, deps.ids.uuid()))).toBe("not_found");
  });

  test("after a rejection the person waits 24 hours; after a cancel they may ask at once", async () => {
    const f = await fixture();
    const first = await createJoinRequest(f.run, f.asker, f.spaceId);
    await cancelJoinRequest(f.run, f.asker, first.joinRequestId);
    const second = await createJoinRequest(f.run, f.asker, f.spaceId);
    expect(second.joinRequestId).not.toBe(first.joinRequestId);
    await resolveJoinRequest(f.run, f.admin, second.joinRequestId, { decision: "rejected" });

    clock.advance(23 * HOUR);
    const refused = await createJoinRequest(f.run, f.asker, f.spaceId).catch((error) => error);
    expect(refused).toBeInstanceOf(AppError);
    expect(refused.code).toBe("rate_limited");
    expect(refused.details).toEqual({ retryAfterMs: HOUR });
    clock.advance(HOUR);
    expect((await createJoinRequest(f.run, f.asker, f.spaceId)).state).toBe("pending");
  });
});

describe("F-ADM-03 reading requests", () => {
  test("only Owner/Admin list them, newest first with a signed cursor and a state filter", async () => {
    const f = await fixture();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      clock.advance(1000);
      ids.push((await createJoinRequest(f.run, await newUser("many"), f.spaceId)).joinRequestId);
    }
    for (const actor of [f.member, f.guest, f.asker])
      expect(await codeOf(listJoinRequests(deps, actor, f.spaceId, query()))).toBe("forbidden");

    const first = await listJoinRequests(deps, f.admin, f.spaceId, query({ limit: 2 }));
    const second = await listJoinRequests(
      deps,
      f.owner,
      f.spaceId,
      query({ limit: 2, cursor: first.nextCursor }),
    );
    expect([...first.items, ...second.items].map((item) => item.joinRequestId)).toEqual(ids.toReversed());
    expect(second.nextCursor).toBeNull();
    expect(
      await codeOf(listJoinRequests(deps, f.owner, f.spaceId, query({ cursor: `${first.nextCursor}x` }))),
    ).toBe("validation_failed");

    await resolveJoinRequest(f.run, f.owner, ids[0] ?? "", { decision: "rejected" });
    expect((await listJoinRequests(deps, f.owner, f.spaceId, query())).items).toHaveLength(2);
    expect(
      (await listJoinRequests(deps, f.owner, f.spaceId, query({ state: "rejected" }))).items.map(
        (item) => item.joinRequestId,
      ),
    ).toEqual([ids[0] ?? ""]);
  });

  test("getMyJoinRequest returns the latest request of the caller; none, private or deleted is not_found", async () => {
    const f = await fixture();
    expect(await codeOf(getMyJoinRequest(deps, f.asker, f.spaceId))).toBe("not_found");
    const first = await createJoinRequest(f.run, f.asker, f.spaceId);
    await cancelJoinRequest(f.run, f.asker, first.joinRequestId);
    clock.advance(1000);
    const second = await createJoinRequest(f.run, f.asker, f.spaceId);
    expect(await getMyJoinRequest(deps, f.asker, f.spaceId)).toEqual(second);
    expect(await codeOf(getMyJoinRequest(deps, f.admin, f.spaceId))).toBe("not_found");
    await deps.db.update(spaces).set({ visibility: "private" }).where(eq(spaces.id, f.spaceId));
    expect(await codeOf(getMyJoinRequest(deps, f.asker, f.spaceId))).toBe("not_found");
    await deps.db
      .update(spaces)
      .set({ visibility: "public", deletedAt: deps.clock.now() })
      .where(eq(spaces.id, f.spaceId));
    expect(await codeOf(getMyJoinRequest(deps, f.asker, f.spaceId))).toBe("not_found");
  });
});

describe("F-ADM-03 resolveJoinRequest", () => {
  test("two approvers at once add one member and publish one event", async () => {
    const f = await fixture();
    const { joinRequestId } = await createJoinRequest(f.run, f.asker, f.spaceId);
    f.events.length = 0;
    const [a, b] = await Promise.all([
      resolveJoinRequest(f.run, f.owner, joinRequestId, { decision: "approved" }),
      resolveJoinRequest(f.run, f.admin, joinRequestId, { decision: "approved" }),
    ]);
    expect(a).toEqual(b);
    expect(await getRole(deps, f.spaceId, f.asker)).toBe("member");
    expect(f.events).toHaveLength(1);
    expect(f.events).toMatchObject([
      {
        type: "join.resolved",
        data: { joinRequestId, userId: f.asker, state: "approved", resolvedBy: a.resolvedBy },
      },
    ]);
    expect(await codeOf(resolveJoinRequest(f.run, f.owner, joinRequestId, { decision: "rejected" }))).toBe(
      "conflict",
    );
  });

  test("members, guests and outsiders cannot decide; an unknown request is not_found", async () => {
    const f = await fixture();
    const { joinRequestId } = await createJoinRequest(f.run, f.asker, f.spaceId);
    for (const actor of [f.member, f.guest, f.asker])
      expect(await codeOf(resolveJoinRequest(f.run, actor, joinRequestId, { decision: "approved" }))).toBe(
        "forbidden",
      );
    expect(await codeOf(resolveJoinRequest(f.run, f.owner, deps.ids.uuid(), { decision: "approved" }))).toBe(
      "not_found",
    );
    expect(await stateOf(joinRequestId)).toBe("pending");
    expect(await getRole(deps, f.spaceId, f.asker)).toBeNull();
  });

  test("a full xóm keeps the request pending; one free slot goes to one of two requests", async () => {
    const f = await fixture();
    const first = await createJoinRequest(f.run, f.asker, f.spaceId);
    const second = await createJoinRequest(f.run, await newUser("second"), f.spaceId);
    await fillTo(f.spaceId, 49);
    const results = await Promise.all(
      [first, second].map(({ joinRequestId }) =>
        codeOf(resolveJoinRequest(f.run, f.owner, joinRequestId, { decision: "approved" })),
      ),
    );
    expect(results.toSorted()).toEqual(["no error", "quota_exceeded"]);
    const states = await Promise.all([stateOf(first.joinRequestId), stateOf(second.joinRequestId)]);
    expect(states.toSorted()).toEqual(["approved", "pending"]);
    expect(await deps.db.select().from(spaceMembers).where(eq(spaceMembers.spaceId, f.spaceId))).toHaveLength(
      50,
    );
  });

  test("a banned requester cannot be approved, and an open xóm no longer approves but can reject", async () => {
    const f = await fixture();
    const { joinRequestId } = await createJoinRequest(f.run, f.asker, f.spaceId);
    const ban = and(eq(spaceBans.spaceId, f.spaceId), eq(spaceBans.userId, f.asker));
    await deps.db.insert(spaceBans).values({ spaceId: f.spaceId, userId: f.asker, bannedBy: f.owner });
    const approve = () => codeOf(resolveJoinRequest(f.run, f.owner, joinRequestId, { decision: "approved" }));
    expect(await approve()).toBe("forbidden");
    await deps.db.delete(spaceBans).where(ban);

    await updateSpace(f.run, f.owner, f.spaceId, { joinPolicy: "open" });
    expect(await stateOf(joinRequestId)).toBe("pending");
    expect(await getRole(deps, f.spaceId, f.asker)).toBeNull();
    expect(await approve()).toBe("conflict");
    const rejected = await resolveJoinRequest(f.run, f.owner, joinRequestId, { decision: "rejected" });
    expect(rejected).toMatchObject({ state: "rejected", resolvedBy: f.owner });
  });
});

describe("F-ADM-03 requests that end another way", () => {
  test("the requester cancels once; someone else's request is hidden; an ended one is a conflict", async () => {
    const f = await fixture();
    const first = await createJoinRequest(f.run, f.asker, f.spaceId);
    f.events.length = 0;
    expect(await codeOf(cancelJoinRequest(f.run, f.owner, first.joinRequestId))).toBe("not_found");
    await cancelJoinRequest(f.run, f.asker, first.joinRequestId);
    await cancelJoinRequest(f.run, f.asker, first.joinRequestId);
    expect(f.events.map((event) => event.data)).toEqual([
      {
        joinRequestId: first.joinRequestId,
        userId: f.asker,
        state: "cancelled",
        resolvedBy: f.asker,
      },
    ]);
    const second = await createJoinRequest(f.run, f.asker, f.spaceId);
    await resolveJoinRequest(f.run, f.owner, second.joinRequestId, { decision: "approved" });
    expect(await codeOf(cancelJoinRequest(f.run, f.asker, second.joinRequestId))).toBe("conflict");
  });

  test("an invite bypasses approval, cancels the request and respects the member limit", async () => {
    const f = await fixture();
    const invite = await createInvite(deps, f.owner, f.spaceId, {
      role: "member",
      maxUses: 100,
      expiresInHours: 168,
    });
    const { joinRequestId } = await createJoinRequest(f.run, f.asker, f.spaceId);
    f.events.length = 0;
    await fillTo(f.spaceId, 50);
    expect(await codeOf(acceptInvite(f.run, f.asker, invite.code))).toBe("quota_exceeded");
    expect(await stateOf(joinRequestId)).toBe("pending");
    expect(f.events).toEqual([]);
    expect((await acceptInvite(f.run, f.owner, invite.code)).role).toBe("owner");

    await deps.db
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.userId, f.guest)));
    expect((await acceptInvite(f.run, f.asker, invite.code)).role).toBe("member");
    expect(await stateOf(joinRequestId)).toBe("cancelled");
    expect(f.events).toMatchObject([
      {
        type: "join.resolved",
        data: { joinRequestId, userId: f.asker, state: "cancelled", resolvedBy: null },
      },
    ]);
  });

  test("joining by yourself after the xóm opens cancels only your own request", async () => {
    const f = await fixture();
    const mine = await createJoinRequest(f.run, f.asker, f.spaceId);
    const other = await createJoinRequest(f.run, await newUser("other"), f.spaceId);
    await updateSpace(f.run, f.owner, f.spaceId, { joinPolicy: "open" });
    expect((await joinSpace(f.run, f.asker, f.spaceId)).role).toBe("member");
    expect(await stateOf(mine.joinRequestId)).toBe("cancelled");
    expect(await stateOf(other.joinRequestId)).toBe("pending");
  });

  test("changing to private cancels every pending request", async () => {
    const f = await fixture();
    const first = await createJoinRequest(f.run, f.asker, f.spaceId);
    const second = await createJoinRequest(f.run, await newUser("other"), f.spaceId);
    f.events.length = 0;
    await updateSpace(f.run, f.owner, f.spaceId, { visibility: "private" });
    expect(await stateOf(first.joinRequestId)).toBe("cancelled");
    expect(await stateOf(second.joinRequestId)).toBe("cancelled");
    expect(f.events.map((event) => event.type)).toEqual(["join.resolved", "join.resolved"]);
  });
});
