import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import {
  completeChatImage,
  createChatImage,
  getPrivateChatImage,
  purgePrivateChatImages,
  storePrivateChatMessage,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, objectStore } = useServices("private_chat_images");

test("only verified images can bind once and only the original, still-authorized audience can read", async () => {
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
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const ticket = await createChatImage(deps, author, {
    channel: "zone",
    spaceId,
    zoneId,
    contentType: "image/png",
    sizeBytes: png.byteLength,
  });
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
    fileId: null,
    t: now,
  };
  await expect(
    storePrivateChatMessage(deps, spaceId, message, ticket.chatImageId, [viewer]),
  ).rejects.toMatchObject({ code: "not_found" });
  await objectStore.put(`chat-image-staging/chat-images/${ticket.chatImageId}`, png, {
    contentType: "image/png",
  });
  await completeChatImage(deps, author, ticket.chatImageId);
  await storePrivateChatMessage(deps, spaceId, message, ticket.chatImageId, [viewer]);

  const url = await getPrivateChatImage(deps, viewer, message.chatMessageId);
  expect(Date.parse(url.expiresAt) - now).toBe(300_000);
  await expect(getPrivateChatImage(deps, laterMember, message.chatMessageId)).rejects.toMatchObject({
    code: "not_found",
  });
  await expect(
    storePrivateChatMessage(
      deps,
      spaceId,
      { ...message, chatMessageId: Bun.randomUUIDv7() },
      ticket.chatImageId,
      [viewer],
    ),
  ).rejects.toMatchObject({ code: "conflict" });
  await deps.db.update(schema.zones).set({ privacy: "private" }).where(eq(schema.zones.id, zoneId));
  await expect(getPrivateChatImage(deps, viewer, message.chatMessageId)).rejects.toMatchObject({
    code: "not_found",
  });
  await deps.db
    .update(schema.chatMessages)
    .set({ deletedAt: new Date(now) })
    .where(eq(schema.chatMessages.id, message.chatMessageId));
  await expect(getPrivateChatImage(deps, author, message.chatMessageId)).rejects.toMatchObject({
    code: "not_found",
  });
  const after = { ...deps, clock: { now: () => new Date(now + 31 * 86_400_000) } };
  expect(await purgePrivateChatImages(after)).toEqual({ purged: 1 });
});
