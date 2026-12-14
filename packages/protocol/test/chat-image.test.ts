import { expect, test } from "bun:test";
import { ChatSend } from "#src/realtime/chat.ts";

function message(channel: "space" | "zone" | "dm", text = "") {
  return { type: "chat:send", clientMsgId: "image-test-01", channel, text };
}

test("chat accepts text-only messages with no images", () => {
  expect(ChatSend.safeParse(message("space", "hello")).success).toBe(true);
  expect(ChatSend.safeParse(message("zone", "hello")).success).toBe(true);
  expect(ChatSend.safeParse(message("dm", "hello")).success).toBe(true);
  expect(ChatSend.safeParse({ ...message("space", "hello"), fileIds: [], chatImageIds: [] }).success).toBe(
    true,
  );
  expect(ChatSend.safeParse({ ...message("dm", "hello"), chatImageIds: [] }).success).toBe(true);
  expect(ChatSend.safeParse(message("space")).success).toBe(false);
});

test("space messages accept one or five file IDs and reject six", () => {
  const fileIds = Array.from({ length: 6 }, () => Bun.randomUUIDv7());
  expect(ChatSend.safeParse({ ...message("space"), fileIds: [fileIds[0]] }).success).toBe(true);
  expect(ChatSend.safeParse({ ...message("space"), fileIds: fileIds.slice(0, 5) }).success).toBe(true);
  expect(ChatSend.safeParse({ ...message("space"), fileIds }).success).toBe(false);
  expect(ChatSend.safeParse({ ...message("space"), fileIds: [fileIds[0]], text: "caption" }).success).toBe(
    true,
  );
});

test("private messages accept one or five image IDs and reject six", () => {
  const chatImageIds = Array.from({ length: 6 }, () => Bun.randomUUIDv7());
  expect(ChatSend.safeParse({ ...message("zone"), chatImageIds: [chatImageIds[0]] }).success).toBe(true);
  expect(ChatSend.safeParse({ ...message("dm"), chatImageIds: chatImageIds.slice(0, 5) }).success).toBe(true);
  expect(ChatSend.safeParse({ ...message("dm"), chatImageIds }).success).toBe(false);
});

test("chat rejects mixed image fields, duplicate IDs and images in the wrong channel", () => {
  const id = Bun.randomUUIDv7();
  expect(
    ChatSend.safeParse({ ...message("space"), fileIds: [id], chatImageIds: [Bun.randomUUIDv7()] }).success,
  ).toBe(false);
  expect(ChatSend.safeParse({ ...message("zone"), fileIds: [id] }).success).toBe(false);
  expect(ChatSend.safeParse({ ...message("space"), chatImageIds: [id] }).success).toBe(false);
  expect(ChatSend.safeParse({ ...message("space"), fileIds: [id, id] }).success).toBe(false);
  expect(ChatSend.safeParse({ ...message("dm"), chatImageIds: [id, id] }).success).toBe(false);
});
