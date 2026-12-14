import { describe, expect, test } from "bun:test";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  checkDm,
  createSpace,
  deleteChatMessage,
  insertChatRows,
  listDmMessages,
  listDmThreads,
  listSpaceChat,
  loadMentionMembers,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { chatMessages, spaceMembers, userSettings, users, zoneAccess, zones } = schema;
const { deps, signUp, codeOf } = useServices("chat_history");

async function setupSpace() {
  const owner = (await signUp("owner")).user.id;
  const space = await createSpace(deps, owner, {
    name: "Xóm chat",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const zoneRows = await deps.db.select().from(zones).where(eq(zones.spaceId, space.spaceId));
  const zoneId = zoneRows.find((z) => z.zoneKey === "meeting-a")!.id;
  const join = async (role: "admin" | "member" | "guest", label: string = role) => {
    const userId = (await signUp(label)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId, role });
    return userId;
  };
  return { owner, spaceId: space.spaceId, zoneId, join };
}

describe("chat history and DM over REST", () => {
  test("stores and returns ordered space image IDs", async () => {
    const s = await setupSpace();
    const now = deps.clock.now();
    const fileIds = [deps.ids.uuid(), deps.ids.uuid()];
    await deps.db.insert(schema.files).values(
      fileIds.map((id, index) => ({
        id,
        spaceId: s.spaceId,
        name: `image-${index}.png`,
        objectKey: `spaces/${s.spaceId}/files/${id}`,
        sizeBytes: 8,
        mime: "image/png",
        source: "chat" as const,
        uploadedBy: s.owner,
        completedAt: now,
      })),
    );
    const chatMessageId = deps.ids.uuid();
    await insertChatRows(deps.db, [
      {
        spaceId: s.spaceId,
        message: {
          chatMessageId,
          channel: "space",
          spaceId: s.spaceId,
          zoneId: null,
          senderId: s.owner,
          toUserId: null,
          text: "",
          mentions: [],
          mentionAll: false,
          fileIds,
          chatImageIds: [],
          t: now.getTime(),
        },
      },
    ]);
    const history = await listSpaceChat(deps, s.owner, s.spaceId, {
      channel: "space",
      limit: 50,
    });
    expect(history.items[0]?.fileIds).toEqual(fileIds);
    expect(history.items[0]?.chatImageIds).toEqual([]);
  });

  test("private zone history and mention candidates follow membership and zone access", async () => {
    const s = await setupSpace();
    const allowed = await s.join("member", "allowed");
    const denied = await s.join("member", "denied");
    const outsider = (await signUp("outsider-private")).user.id;
    await deps.db.update(zones).set({ privacy: "private" }).where(eq(zones.id, s.zoneId));
    await deps.db.insert(zoneAccess).values({ zoneId: s.zoneId, userId: allowed, grantedBy: s.owner });
    await deps.db.insert(chatMessages).values({
      id: deps.ids.uuid(),
      channel: "zone",
      spaceId: s.spaceId,
      zoneId: s.zoneId,
      authorId: s.owner,
      body: "Hello @allowed",
      mentions: [allowed],
      mentionAll: true,
    });

    const candidates = await loadMentionMembers(deps, s.spaceId, [allowed, denied, outsider]);
    expect(candidates.has(outsider)).toBe(false);
    expect(candidates.get(allowed)?.zoneAccess.has(s.zoneId)).toBe(true);
    expect(candidates.get(denied)?.zoneAccess.has(s.zoneId)).toBe(false);
    const history = await listSpaceChat(deps, allowed, s.spaceId, {
      channel: "zone",
      zoneId: s.zoneId,
      limit: 50,
    });
    expect(history.items[0]?.mentionAll).toBe(true);
    expect(history.items[0]?.mentions).toEqual([allowed]);
    expect(
      await codeOf(listSpaceChat(deps, denied, s.spaceId, { channel: "zone", zoneId: s.zoneId, limit: 50 })),
    ).toBe("forbidden");
  });

  test("paginates 50 space messages and restricts room history to the space and its members", async () => {
    const s = await setupSpace();
    const member = await s.join("member", "m1");
    const guest = await s.join("guest", "g1");
    const outsider = (await signUp("outsider")).user.id;

    const base = deps.clock.now().getTime();
    const rows = Array.from({ length: 55 }, (_, i) => ({
      id: deps.ids.uuid(),
      channel: "space" as const,
      spaceId: s.spaceId,
      zoneId: null,
      authorId: member,
      body: `msg-${i}`,
      mentions: i === 54 ? [guest] : [],
      createdAt: new Date(base + i * 1000),
    }));
    await deps.db.insert(chatMessages).values(rows);

    const p1 = await listSpaceChat(deps, guest, s.spaceId, { channel: "space", limit: 50 });
    expect(p1.items).toHaveLength(50);
    expect(p1.items[0]?.text).toBe("msg-54");
    expect(p1.items[0]?.mentions).toEqual([guest]);
    expect(p1.nextCursor).not.toBeNull();

    const p2 = await listSpaceChat(deps, guest, s.spaceId, {
      channel: "space",
      cursor: p1.nextCursor ?? undefined,
      limit: 50,
    });
    expect(p2.items).toHaveLength(5);
    expect(p2.items[4]?.text).toBe("msg-0");
    expect(p2.nextCursor).toBeNull();

    expect(await codeOf(listSpaceChat(deps, outsider, s.spaceId, { channel: "space", limit: 50 }))).toBe(
      "not_found",
    );

    await deps.db.insert(chatMessages).values({
      id: deps.ids.uuid(),
      channel: "zone",
      spaceId: s.spaceId,
      zoneId: s.zoneId,
      authorId: s.owner,
      body: "Zone message",
      createdAt: new Date(base + 60_000),
    });

    expect(
      await codeOf(
        listSpaceChat(deps, outsider, s.spaceId, { channel: "zone", zoneId: s.zoneId, limit: 50 }),
      ),
    ).toBe("not_found");

    expect(await codeOf(listSpaceChat(deps, member, s.spaceId, { channel: "zone", limit: 50 }))).toBe(
      "validation_failed",
    );

    const otherSpace = await createSpace(deps, s.owner, {
      name: "Other space",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    expect(
      await codeOf(
        listSpaceChat(deps, s.owner, otherSpace.spaceId, { channel: "zone", zoneId: s.zoneId, limit: 50 }),
      ),
    ).toBe("not_found");

    const allowed = await listSpaceChat(deps, guest, s.spaceId, {
      channel: "zone",
      zoneId: s.zoneId,
      limit: 50,
    });
    expect(allowed.items.map((m) => m.text)).toEqual(["Zone message"]);
  });

  test("lists DM threads and messages across spaces, checks unknown 404 and delete permissions", async () => {
    const s = await setupSpace();
    const alice = await s.join("member", "alice");
    const admin = await s.join("admin", "admin");
    const otherSpaceUser = (await signUp("other-space")).user.id;
    const outsider = (await signUp("outsider2")).user.id;

    await deps.db
      .insert(userSettings)
      .values({ userId: otherSpaceUser, settings: { privacy: { dmFrom: "everyone" } } })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { settings: { privacy: { dmFrom: "everyone" } } },
      });
    expect(await checkDm(deps, alice, otherSpaceUser)).toBe("ok");

    const [low, high] = alice < otherSpaceUser ? [alice, otherSpaceUser] : [otherSpaceUser, alice];
    const base = deps.clock.now().getTime();
    const dm1 = deps.ids.uuid();
    const dm2 = deps.ids.uuid();
    await deps.db.insert(chatMessages).values([
      {
        id: dm1,
        channel: "dm",
        spaceId: null,
        zoneId: null,
        dmUserLow: low,
        dmUserHigh: high,
        authorId: alice,
        body: "chào bạn",
        createdAt: new Date(base),
      },
      {
        id: dm2,
        channel: "dm",
        spaceId: null,
        zoneId: null,
        dmUserLow: low,
        dmUserHigh: high,
        authorId: otherSpaceUser,
        body: "chào lại",
        createdAt: new Date(base + 1000),
      },
    ]);

    const threads = await listDmThreads(deps, alice, { limit: 20 });
    expect(threads.items).toHaveLength(1);
    expect(threads.items[0]?.withUser.userId).toBe(otherSpaceUser);
    expect(threads.items[0]?.lastMessage.text).toBe("chào lại");

    const dmPage = await listDmMessages(deps, alice, otherSpaceUser, { limit: 50 });
    expect(dmPage.items.map((m) => m.text)).toEqual(["chào lại", "chào bạn"]);
    expect(dmPage.items.map((m) => m.mentions)).toEqual([[], []]);
    expect(dmPage.items.map((m) => m.mentionAll)).toEqual([false, false]);
    expect(threads.items[0]?.lastMessage.mentionAll).toBe(false);

    const outsiderView = await listDmMessages(deps, outsider, otherSpaceUser, { limit: 50 });
    expect(outsiderView.items).toEqual([]);

    expect(
      await codeOf(listDmMessages(deps, alice, "0194d6c0-0000-7000-8000-000000000000", { limit: 50 })),
    ).toBe("not_found");

    await deps.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, outsider));
    expect(await codeOf(listDmMessages(deps, alice, outsider, { limit: 50 }))).toBe("not_found");

    const published: BusEvent[] = [];
    const recording = {
      ...deps,
      eventBus: { ...deps.eventBus, publish: async (event: BusEvent) => void published.push(event) },
    };
    expect(await codeOf(deleteChatMessage(recording, alice, dm2))).toBe("forbidden");
    await deleteChatMessage(recording, alice, dm1);
    expect(published).toMatchObject([
      {
        type: "chat.removed",
        spaceId: null,
        data: { chatMessageId: dm1, channel: "dm", zoneId: null, dmUserIds: expect.arrayContaining([alice]) },
      },
    ]);
    expect(await codeOf(deleteChatMessage(recording, alice, dm1))).toBe("not_found");
    expect(published).toHaveLength(1);
    const afterDmDelete = await listDmMessages(deps, alice, otherSpaceUser, { limit: 50 });
    expect(afterDmDelete.items.map((m) => m.text)).toEqual(["chào lại"]);

    const spaceMsgId = deps.ids.uuid();
    await deps.db.insert(chatMessages).values({
      id: spaceMsgId,
      channel: "space",
      spaceId: s.spaceId,
      zoneId: null,
      authorId: s.owner,
      body: "tin chủ xóm",
      createdAt: new Date(base + 2000),
    });

    expect(await codeOf(deleteChatMessage(recording, alice, spaceMsgId))).toBe("forbidden");
    await deleteChatMessage(recording, admin, spaceMsgId);
    expect(published[1]).toMatchObject({
      type: "chat.removed",
      spaceId: s.spaceId,
      data: { chatMessageId: spaceMsgId, channel: "space", zoneId: null, dmUserIds: null },
    });
    const spaceMsgs = await listSpaceChat(deps, alice, s.spaceId, { channel: "space", limit: 50 });
    expect(spaceMsgs.items).toEqual([]);
  });
});
