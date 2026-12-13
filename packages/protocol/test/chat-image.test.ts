import { expect, test } from "bun:test";
import { ChatSend } from "#src/realtime/chat.ts";

test("an empty caption requires an image in the space channel", () => {
  const message = { type: "chat:send", clientMsgId: "image-test-01", channel: "space", text: "" };
  const fileId = Bun.randomUUIDv7();
  expect(ChatSend.safeParse(message).success).toBe(false);
  expect(ChatSend.safeParse({ ...message, fileId }).success).toBe(true);
  expect(ChatSend.safeParse({ ...message, channel: "zone", fileId }).success).toBe(false);
  expect(ChatSend.safeParse({ ...message, channel: "dm", text: "private", fileId }).success).toBe(false);
  expect(ChatSend.safeParse({ ...message, channel: "zone", text: "hello" }).success).toBe(true);
});
