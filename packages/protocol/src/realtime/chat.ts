import { z } from "zod";
import { ChatChannel, ChatMentions, ChatText, EpochMs, Id } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { ClientMsgId, defineMessage } from "./define.ts";

export const RtChatMessage = named(
  "RtChatMessage",
  z.object({
    chatMessageId: Id,
    channel: ChatChannel,
    spaceId: Id.nullable(),
    zoneId: Id.nullable(),
    senderId: Id,
    toUserId: Id.nullable(),
    text: z.string().max(2000),
    mentions: ChatMentions,
    mentionAll: z.boolean(),
    fileId: Id.nullable(),
    chatImageId: Id.optional(),
    t: EpochMs,
  }),
  "ChatMessage in realtime (time is epoch ms).",
);

export const ChatSend = defineMessage(
  "chat:send",
  {
    clientMsgId: ClientMsgId,
    channel: ChatChannel,
    text: ChatText,
    mentions: ChatMentions.optional(),
    mentionAll: z.boolean().optional(),
    toUserId: Id.optional(),
    fileId: Id.optional(),
    chatImageId: Id.optional(),
  },
  {
    direction: "c2s",
    summary:
      "Send text to a chat channel, or attach a verified image in the matching channel. An image can have an empty caption.",
    ack: true,
    rate: { max: 5, perMs: 10_000 },
  },
  (message) => {
    if (message.chatImageId) return message.channel !== "space" && !message.fileId;
    return message.fileId ? message.channel === "space" : message.text.length > 0;
  },
);

export const ChatMessageMsg = defineMessage(
  "chat:message",
  { chatMessage: RtChatMessage },
  {
    direction: "s2c",
    summary: "A new message. The space/zone channel shows a bubble above the avatar for 4 seconds.",
    audience: "space: the whole space; zone: people in the zone; dm: the two people",
  },
);

export const ChatHistory = defineMessage(
  "chat:history",
  {
    channel: z.literal("zone"),
    zoneId: Id,
    chatMessages: z.array(RtChatMessage).max(50),
  },
  {
    direction: "s2c",
    summary: "Zone chat history, sent right after zone:entered to the person who just entered.",
    audience: "the person who just entered the zone",
  },
);

export const ChatRemoved = defineMessage(
  "chat:removed",
  { chatMessageId: Id, channel: ChatChannel, t: EpochMs },
  {
    direction: "s2c",
    summary: "A message was deleted (by the sender or by moderation).",
    audience: "everyone who received that message",
  },
);
