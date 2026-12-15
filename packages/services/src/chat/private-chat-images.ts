import { can, canEnterPrivateZone } from "@xom/core/rules";
import { isFileContentType, matchesMagicBytes } from "@xom/core/rules/files";
import { type DbOrTx, schema } from "@xom/db";
import { CHAT_IMAGE_CONTENT_TYPES, type CreateChatImageRequest, MAX_FILE_BYTES } from "@xom/protocol";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { type ChatMessage, chatRow } from "#src/chat/chat-row.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, notFound } from "#src/shared/errors.ts";
import { checkDm } from "#src/world/dm.ts";

const { chatImages, chatMessageImages, chatMessages, spaceMembers, spaces, users, zoneAccess, zones } =
  schema;
const FIVE_MINUTES = 300;
const DAY = 86_400_000;
const unavailable = () => notFound("Không tìm thấy ảnh trong tin nhắn.");
const stagingKey = (key: string) => `chat-image-staging/${key}`;

async function zoneAccessAllowed(
  db: DbOrTx,
  actorId: string,
  spaceId: string,
  zoneId: string,
  write: boolean,
) {
  const [current] = await db
    .select({ role: spaceMembers.role, privacy: zones.privacy })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .innerJoin(zones, and(eq(zones.spaceId, spaceMembers.spaceId), eq(zones.id, zoneId)))
    .where(
      and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, actorId), isNull(spaces.deletedAt)),
    );
  if (!current || (write && !can(current.role, "file.upload"))) return false;
  if (current.privacy !== "private" || canEnterPrivateZone(current.role, false)) return true;
  const [grant] = await db
    .select({ userId: zoneAccess.userId })
    .from(zoneAccess)
    .where(and(eq(zoneAccess.zoneId, zoneId), eq(zoneAccess.userId, actorId)));
  return canEnterPrivateZone(current.role, Boolean(grant));
}

async function activeDm(deps: Pick<Deps, "db">, senderId: string, peerId: string) {
  if (senderId === peerId) return false;
  const active = await deps.db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, [senderId, peerId]), isNull(users.deletedAt)));
  return active.length === 2 && (await checkDm(deps, senderId, peerId)) === "ok";
}

export async function createChatImage(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore" | "rateLimiter">,
  actorId: string,
  input: CreateChatImageRequest,
) {
  const scope =
    input.channel === "zone"
      ? { spaceId: input.spaceId, zoneId: input.zoneId, peerId: null }
      : { spaceId: null, zoneId: null, peerId: input.toUserId };
  const allowed =
    input.channel === "zone"
      ? await zoneAccessAllowed(deps.db, actorId, input.spaceId, input.zoneId, true)
      : await activeDm(deps, actorId, input.toUserId);
  if (!allowed) throw unavailable();
  const limit = await deps.rateLimiter.consume({
    key: `chat-image:${actorId}`,
    policyName: "chat-image",
    limit: 10,
    windowSeconds: 3600,
  });
  if (!limit.allowed)
    throw new AppError("rate_limited", "Bạn đã đạt giới hạn tải ảnh trong giờ này.", {
      retryAfterMs: limit.retryAfterMs,
    });

  const chatImageId = deps.ids.uuid();
  const objectKey = `chat-images/${chatImageId}`;
  const timestamp = deps.clock.now();
  await deps.db.insert(chatImages).values({
    id: chatImageId,
    channel: input.channel,
    ...scope,
    uploaderId: actorId,
    objectKey,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    createdAt: timestamp,
  });
  const store = deps.objectStore;
  const sign = store.presignPutExact?.bind(store) ?? store.presignPut.bind(store);
  const ticket = await sign(stagingKey(objectKey), input.contentType, input.sizeBytes, FIVE_MINUTES);
  return {
    chatImageId,
    uploadUrl: ticket.url,
    uploadHeaders: ticket.headers,
    expiresAt: new Date(timestamp.getTime() + FIVE_MINUTES * 1000).toISOString(),
  };
}

export async function completeChatImage(
  deps: Pick<Deps, "db" | "clock" | "objectStore">,
  actorId: string,
  chatImageId: string,
) {
  const [row] = await deps.db.select().from(chatImages).where(eq(chatImages.id, chatImageId));
  if (!row || row.uploaderId !== actorId) throw unavailable();
  if (row.verifiedAt) return { chatImageId };
  if (deps.clock.now().getTime() - row.createdAt.getTime() >= FIVE_MINUTES * 1000)
    throw conflict("Lượt tải ảnh đã hết hạn.");
  const inputKey = stagingKey(row.objectKey);
  const meta = await deps.objectStore.head(inputKey);
  if (!meta || meta.sizeBytes !== row.sizeBytes || meta.sizeBytes > MAX_FILE_BYTES)
    throw new AppError("validation_failed", "Kích thước ảnh không khớp hoặc ảnh chưa tải xong.");
  const bytes = await deps.objectStore.readHead(inputKey, row.sizeBytes);
  if (
    !bytes ||
    bytes.length !== row.sizeBytes ||
    !isFileContentType(row.contentType) ||
    !(CHAT_IMAGE_CONTENT_TYPES as readonly string[]).includes(row.contentType) ||
    !matchesMagicBytes(row.contentType, bytes)
  ) {
    throw new AppError("file_type_not_allowed", "Ảnh không hợp lệ.");
  }
  await deps.db.transaction(async (tx) => {
    const [locked] = await tx.select().from(chatImages).where(eq(chatImages.id, chatImageId)).for("update");
    if (!locked || locked.uploaderId !== actorId) throw unavailable();
    if (locked.verifiedAt) return;
    if (deps.clock.now().getTime() - locked.createdAt.getTime() >= FIVE_MINUTES * 1000)
      throw conflict("Lượt tải ảnh đã hết hạn.");
    if (!deps.objectStore.put) throw new Error("object store does not support verified chat images");
    await deps.objectStore.put(locked.objectKey, bytes, { contentType: locked.contentType });
    await tx.update(chatImages).set({ verifiedAt: deps.clock.now() }).where(eq(chatImages.id, chatImageId));
  });
  return { chatImageId };
}

export async function storePrivateChatMessage(
  deps: Pick<Deps, "db">,
  spaceId: string,
  message: ChatMessage,
  chatImageIds: readonly string[],
  recipients: readonly string[],
) {
  if (message.channel !== "zone" && message.channel !== "dm") throw unavailable();
  if (message.fileIds.length || chatImageIds.length < 1 || chatImageIds.length > 5)
    throw new AppError("validation_failed", "Tin nhắn riêng tư phải có từ 1 đến 5 ảnh.");
  if (new Set(chatImageIds).size !== chatImageIds.length)
    throw new AppError("validation_failed", "Danh sách ảnh đính kèm không được trùng lặp.");
  const peer = message.toUserId;
  if (message.channel === "dm" && (!peer || !(await activeDm(deps, message.senderId, peer))))
    throw unavailable();
  if (
    message.channel === "zone" &&
    (!message.zoneId || !(await zoneAccessAllowed(deps.db, message.senderId, spaceId, message.zoneId, true)))
  )
    throw unavailable();

  return deps.db.transaction(async (tx) => {
    const lockedImages = await tx
      .select()
      .from(chatImages)
      .where(inArray(chatImages.id, [...chatImageIds]))
      .orderBy(asc(chatImages.id))
      .for("update");
    if (lockedImages.length !== chatImageIds.length) throw unavailable();
    const images = await tx
      .select()
      .from(chatMessageImages)
      .where(inArray(chatMessageImages.chatImageId, [...chatImageIds]));
    if (images.length) {
      if (
        images.length === chatImageIds.length &&
        images.every((image) => image.chatMessageId === message.chatMessageId)
      )
        return;
      throw conflict("Ảnh này đã được gửi trong một tin nhắn khác.");
    }
    const imagesById = new Map(lockedImages.map((image) => [image.id, image]));
    for (const chatImageId of chatImageIds) {
      const image = imagesById.get(chatImageId);
      if (!image?.verifiedAt || image.uploaderId !== message.senderId || image.channel !== message.channel)
        throw unavailable();
      if (
        message.channel === "zone"
          ? image.spaceId !== spaceId || image.zoneId !== message.zoneId
          : image.peerId !== peer
      )
        throw unavailable();
    }
    const audience =
      message.channel === "dm" && peer ? [message.senderId, peer] : [message.senderId, ...recipients];
    await tx.insert(chatMessages).values(chatRow(spaceId, message));
    await tx.insert(chatMessageImages).values(
      chatImageIds.map((chatImageId, position) => ({
        chatMessageId: message.chatMessageId,
        position,
        chatImageId,
        recipientIds: [...new Set(audience)],
        sentAt: new Date(message.t),
      })),
    );
  });
}

export async function getPrivateChatImage(
  deps: Pick<Deps, "db" | "clock" | "objectStore">,
  actorId: string,
  chatMessageId: string,
  chatImageId?: string,
) {
  const [row] = await deps.db
    .select({ message: chatMessages, binding: chatMessageImages, image: chatImages })
    .from(chatMessageImages)
    .innerJoin(chatImages, eq(chatImages.id, chatMessageImages.chatImageId))
    .innerJoin(chatMessages, eq(chatMessages.id, chatMessageImages.chatMessageId))
    .innerJoin(users, and(eq(users.id, actorId), isNull(users.deletedAt)))
    .where(
      and(
        eq(chatMessageImages.chatMessageId, chatMessageId),
        chatImageId ? eq(chatMessageImages.chatImageId, chatImageId) : undefined,
        isNull(chatMessages.deletedAt),
      ),
    )
    .orderBy(asc(chatMessageImages.position))
    .limit(1);
  if (
    !row?.image.verifiedAt ||
    !row.binding.recipientIds.includes(actorId) ||
    row.image.uploaderId !== row.message.authorId ||
    row.image.channel !== row.message.channel ||
    row.binding.chatImageId !== row.image.id
  )
    throw unavailable();

  const { message, image } = row;
  if (message.channel === "zone") {
    if (
      !message.spaceId ||
      !message.zoneId ||
      message.spaceId !== image.spaceId ||
      message.zoneId !== image.zoneId ||
      deps.clock.now().getTime() - message.createdAt.getTime() >= 180 * DAY ||
      !(await zoneAccessAllowed(deps.db, actorId, message.spaceId, message.zoneId, false))
    )
      throw unavailable();
  } else if (message.channel === "dm") {
    const peer = message.authorId === message.dmUserLow ? message.dmUserHigh : message.dmUserLow;
    if (
      !peer ||
      image.peerId !== peer ||
      (actorId !== message.authorId && actorId !== peer) ||
      !(await activeDm(deps, message.authorId, peer))
    )
      throw unavailable();
  } else throw unavailable();

  const signed = await deps.objectStore.presignGet(image.objectKey, {
    contentType: image.contentType,
    contentDisposition: "inline",
    ttlSeconds: FIVE_MINUTES,
  });
  return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
}
