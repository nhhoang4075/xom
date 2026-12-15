import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import { asc, eq } from "drizzle-orm";
import {
  completeChatImage,
  createChatImage,
  getPrivateChatImage,
  listSpaceChat,
  purgePrivateChatImages,
  storePrivateChatMessage,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, objectStore } = useServices("private_chat_images");

async function uploadPng(uploaderId: string, spaceId: string, zoneId: string) {
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const ticket = await createChatImage(deps, uploaderId, {
    channel: "zone",
    spaceId,
    zoneId,
    contentType: "image/png",
    sizeBytes: png.byteLength,
  });
  await objectStore.put(`chat-image-staging/chat-images/${ticket.chatImageId}`, png, {
    contentType: "image/png",
  });
  await completeChatImage(deps, uploaderId, ticket.chatImageId);
  return ticket.chatImageId;
}

test("private chat messages preserve five-image order and validate each image against the audience", async () => {
  const author = await makeUser(deps.db, "imageauthor");
  const viewer = await makeUser(deps.db, "imageviewer");
  const laterMember = await makeUser(deps.db, "latermember");
  const spaceId = await makeSpace(deps.db, author);
  await deps.db.insert(schema.spaceMembers).values([
    { spaceId, userId: viewer, role: "member" },
    { spaceId, userId: laterMember, role: "member" },
  ]);
  const zoneId = Bun.randomUUIDv7();
  await deps.db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, name: "Image room", zoneKey: "image-room" });
  const imageIds: string[] = [];
  for (let index = 0; index < 5; index++) imageIds.push(await uploadPng(author, spaceId, zoneId));
  const foreignImageId = await uploadPng(viewer, spaceId, zoneId);
  const now = deps.clock.now().getTime();
  const message = {
    chatMessageId: Bun.randomUUIDv7(),
    channel: "zone" as const,
    spaceId,
    zoneId,
    senderId: author,
    toUserId: null,
    text: "",
    mentions: [],
    mentionAll: false,
    fileIds: [],
    chatImageIds: imageIds,
    t: now,
  };

  await expect(
    storePrivateChatMessage(deps, spaceId, message, [...imageIds.slice(0, 4), foreignImageId], [viewer]),
  ).rejects.toMatchObject({ code: "not_found" });
  await storePrivateChatMessage(deps, spaceId, message, imageIds, [viewer]);
  const bindings = await deps.db
    .select({
      position: schema.chatMessageImages.position,
      chatImageId: schema.chatMessageImages.chatImageId,
    })
    .from(schema.chatMessageImages)
    .where(eq(schema.chatMessageImages.chatMessageId, message.chatMessageId))
    .orderBy(asc(schema.chatMessageImages.position));
  expect(bindings).toEqual(imageIds.map((chatImageId, position) => ({ position, chatImageId })));
  const history = await listSpaceChat(deps, viewer, spaceId, {
    channel: "zone",
    zoneId,
    limit: 20,
  });
  expect(history.items[0]?.fileIds).toEqual([]);
  expect(history.items[0]?.chatImageIds).toEqual(imageIds);
  expect((await getPrivateChatImage(deps, viewer, message.chatMessageId)).url).toContain(imageIds[0]!);
  const hiddenHistory = await listSpaceChat(deps, laterMember, spaceId, {
    channel: "zone",
    zoneId,
    limit: 20,
  });
  expect(hiddenHistory.items).toEqual([]);

  for (const chatImageId of imageIds) {
    const url = await getPrivateChatImage(deps, viewer, message.chatMessageId, chatImageId);
    expect(Date.parse(url.expiresAt) - now).toBe(300_000);
    await expect(
      getPrivateChatImage(deps, laterMember, message.chatMessageId, chatImageId),
    ).rejects.toMatchObject({ code: "not_found" });
  }
  await expect(
    storePrivateChatMessage(
      deps,
      spaceId,
      { ...message, chatMessageId: Bun.randomUUIDv7() },
      [imageIds[0]!],
      [viewer],
    ),
  ).rejects.toMatchObject({ code: "conflict" });

  await deps.db.update(schema.zones).set({ privacy: "private" }).where(eq(schema.zones.id, zoneId));
  await expect(getPrivateChatImage(deps, viewer, message.chatMessageId, imageIds[0]!)).rejects.toMatchObject({
    code: "not_found",
  });
  await deps.db
    .update(schema.chatMessages)
    .set({ deletedAt: new Date(now) })
    .where(eq(schema.chatMessages.id, message.chatMessageId));
  await expect(getPrivateChatImage(deps, author, message.chatMessageId, imageIds[0]!)).rejects.toMatchObject({
    code: "not_found",
  });
  const after = { ...deps, clock: { now: () => new Date(now + 31 * 86_400_000) } };
  expect(await purgePrivateChatImages(after)).toEqual({ purged: 6 });
});

test("private chat messages reject empty, oversized and duplicate image lists", async () => {
  const author = await makeUser(deps.db, "imageauthorlimits");
  const spaceId = await makeSpace(deps.db, author);
  const zoneId = Bun.randomUUIDv7();
  await deps.db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, name: "Limits room", zoneKey: "limits-room" });
  const imageIds = Array.from({ length: 6 }, () => Bun.randomUUIDv7());
  const message = {
    chatMessageId: Bun.randomUUIDv7(),
    channel: "zone" as const,
    spaceId,
    zoneId,
    senderId: author,
    toUserId: null,
    text: "",
    mentions: [],
    mentionAll: false,
    fileIds: [],
    chatImageIds: [],
    t: deps.clock.now().getTime(),
  };
  await expect(storePrivateChatMessage(deps, spaceId, message, [], [author])).rejects.toMatchObject({
    code: "validation_failed",
  });
  await expect(storePrivateChatMessage(deps, spaceId, message, imageIds, [author])).rejects.toMatchObject({
    code: "validation_failed",
  });
  await expect(
    storePrivateChatMessage(deps, spaceId, message, [imageIds[0]!, imageIds[0]!], [author]),
  ).rejects.toMatchObject({ code: "validation_failed" });
});

test("concurrent messages cannot claim the same private image", async () => {
  const author = await makeUser(deps.db, "imageclaimauthor");
  const viewer = await makeUser(deps.db, "imageclaimviewer");
  const spaceId = await makeSpace(deps.db, author);
  await deps.db.insert(schema.spaceMembers).values({ spaceId, userId: viewer, role: "member" });
  const zoneId = Bun.randomUUIDv7();
  await deps.db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, name: "Claim room", zoneKey: "claim-room" });
  const chatImageId = await uploadPng(author, spaceId, zoneId);
  const message = {
    chatMessageId: Bun.randomUUIDv7(),
    channel: "zone" as const,
    spaceId,
    zoneId,
    senderId: author,
    toUserId: null,
    text: "",
    mentions: [],
    mentionAll: false,
    fileIds: [],
    chatImageIds: [],
    t: deps.clock.now().getTime(),
  };
  const results = await Promise.allSettled([
    storePrivateChatMessage(
      deps,
      spaceId,
      { ...message, chatMessageId: Bun.randomUUIDv7() },
      [chatImageId],
      [viewer],
    ),
    storePrivateChatMessage(
      deps,
      spaceId,
      { ...message, chatMessageId: Bun.randomUUIDv7() },
      [chatImageId],
      [viewer],
    ),
  ]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: { code: "conflict" },
  });
});
