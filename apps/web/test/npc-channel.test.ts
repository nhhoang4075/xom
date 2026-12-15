import { expect, test } from "bun:test";
import type { ClientMessage, NpcReply } from "@xom/protocol";
import { NpcChannel } from "#src/lib/world/npc-channel.ts";

const reply: NpcReply = { userId: crypto.randomUUID(), status: "talking", history: [], remaining: 0 };

function connect() {
  const messages: Extract<ClientMessage, { type: "npc:request" }>[] = [];
  const channel = new NpcChannel((message) => {
    if (message.type !== "npc:request") throw new Error("Unexpected message");
    messages.push(message);
    return true;
  });
  return { messages, channel };
}

test("late replies cannot enter a reopened conversation", async () => {
  const { messages, channel } = connect();
  const old = channel.request({ action: "chat", text: "hello" });
  const stale = messages[0];
  if (!stale) throw new Error("Missing first request");
  channel.cancel();
  await expect(old).rejects.toThrow();
  expect(messages[1]?.request.action).toBe("cancel");
  const next = channel.request({ action: "talk" });
  const fresh = messages[2];
  if (!fresh) throw new Error("Missing new request");
  channel.receive({ type: "npc:replied", requestId: stale.requestId, reply: { ...reply, text: "old" } });
  channel.receive({ type: "npc:replied", requestId: fresh.requestId, reply });
  expect(await next).toEqual(reply);
});

test("disconnection does not replay a previous prompt and direct invites still work", async () => {
  const { channel, messages } = connect();
  const pending = channel.request({ action: "chat", text: "hello" });
  channel.reset();
  await expect(pending).rejects.toThrow();
  const invited = channel.request({ action: "invite" });
  const invite = messages[1];
  if (!invite) throw new Error("Missing invitation");
  expect(invite.request).toEqual({ action: "invite" });
  channel.receive({
    type: "npc:replied",
    requestId: invite.requestId,
    reply: { ...reply, status: "walking" },
  });
  expect((await invited).status).toBe("walking");
  expect(messages).toHaveLength(2);
});

test("the client surfaces private action errors without blocking later actions", async () => {
  const { channel, messages } = connect();
  const pending = channel.request({ action: "chat", text: "hello" });
  const first = messages[0];
  if (!first) throw new Error("Missing first request");
  channel.receive({ type: "npc:replied", requestId: first.requestId, reply, error: "unavailable" });
  await expect(pending).rejects.toThrow("unavailable");
  const next = channel.request({ action: "invite" });
  expect(messages).toHaveLength(2);
  channel.cancel();
  await expect(next).rejects.toThrow();
});
