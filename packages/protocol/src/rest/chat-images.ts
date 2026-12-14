import { z } from "zod";
import { Id, IsoDateTime } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { CHAT_IMAGE_CONTENT_TYPES, DownloadUrl, MAX_FILE_BYTES } from "./activity.ts";
import { defineEndpoint } from "./define.ts";

const metadata = {
  contentType: z.enum(CHAT_IMAGE_CONTENT_TYPES),
  sizeBytes: z.int().min(1).max(MAX_FILE_BYTES),
};
export const CreateChatImageRequest = named(
  "CreateChatImageRequest",
  z.discriminatedUnion("channel", [
    z.strictObject({ ...metadata, channel: z.literal("zone"), spaceId: Id, zoneId: Id }),
    z.strictObject({ ...metadata, channel: z.literal("dm"), toUserId: Id }),
  ]),
);
export type CreateChatImageRequest = z.output<typeof CreateChatImageRequest>;

export const CreateChatImageResponse = named(
  "CreateChatImageResponse",
  z.object({
    chatImageId: Id,
    uploadUrl: z.url(),
    uploadHeaders: z.record(z.string(), z.string()),
    expiresAt: IsoDateTime,
  }),
);
export const ChatImage = named("ChatImage", z.object({ chatImageId: Id }));

export const chatImageEndpoints = [
  defineEndpoint({
    operationId: "createChatImage",
    method: "POST",
    path: "/chat-images",
    tag: "chat",
    summary: "Reserve a private Room or DM image",
    auth: "user",
    permission: "current room member or eligible direct-message sender",
    body: CreateChatImageRequest,
    status: 201,
    response: CreateChatImageResponse,
  }),
  defineEndpoint({
    operationId: "completeChatImage",
    method: "POST",
    path: "/chat-images/:chatImageId/complete",
    tag: "chat",
    summary: "Verify size and bytes of a private chat image",
    auth: "user",
    permission: "uploader",
    params: z.object({ chatImageId: Id }),
    status: 200,
    response: ChatImage,
  }),
  defineEndpoint({
    operationId: "getPrivateChatImage",
    method: "GET",
    path: "/chat-messages/:chatMessageId/image",
    tag: "chat",
    summary: "Sign a five-minute URL for an authorized chat message image",
    auth: "user",
    permission: "a recipient at send time who may still read the message",
    params: z.object({ chatMessageId: Id }),
    query: z.object({ chatImageId: Id.optional() }),
    response: DownloadUrl,
  }),
] as const;
