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
  const old = channel.request("may", { action: "chat", text: "hello" });
  const stale = messages[0];
  if (!stale) throw new Error("Missing first request");
  channel.cancel("may");
  await expect(old).rejects.toThrow();
  expect(messages[1]?.request.action).toBe("cancel");
  const next = channel.request("may", { action: "talk" });
  const fresh = messages[2];
  if (!fresh) throw new Error("Missing new request");
  channel.receive({ type: "npc:replied", requestId: stale.requestId, reply: { ...reply, text: "old" } });
  channel.receive({ type: "npc:replied", requestId: fresh.requestId, reply });
  expect(await next).toEqual(reply);
});

test("disconnection does not replay a previous prompt and direct invites still work", async () => {
  const { channel, messages } = connect();
  const pending = channel.request("may", { action: "chat", text: "hello" });
  channel.reset();
  await expect(pending).rejects.toThrow();
  const invited = channel.request("may", { action: "invite" });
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
  const pending = channel.request("may", { action: "chat", text: "hello" });
  const first = messages[0];
  if (!first) throw new Error("Missing first request");
  channel.receive({ type: "npc:replied", requestId: first.requestId, reply, error: "unavailable" });
  await expect(pending).rejects.toThrow("unavailable");
  const next = channel.request("may", { action: "invite" });
  expect(messages).toHaveLength(2);
  channel.cancel("may");
  await expect(next).rejects.toThrow();
});

test("closing or switching conversations preserves a single confirmed Radio trip", async () => {
  const { messages, channel } = connect();
  const request = { action: "radio_confirm", proposalId: crypto.randomUUID() } as const;
  const trip = channel.request("may", request);
  const confirmation = messages[0];
  if (!confirmation) throw new Error("Missing confirmation");
  expect(confirmation.request).toEqual(request);
  channel.cancel("may");
  await expect(channel.request("may", request)).rejects.toThrow();
  expect(messages).toHaveLength(1);
  const conversation = channel.request("an", { action: "talk" });
  channel.cancel("an");
  await expect(conversation).rejects.toThrow();
  channel.receive({
    type: "npc:replied",
    requestId: confirmation.requestId,
    reply: { ...reply, text: "Đang phát Discoverer" },
  });
  expect((await trip).text).toBe("Đang phát Discoverer");
});

test("a Radio failure does not reject another resident's conversation", async () => {
  const { messages, channel } = connect();
  const trip = channel.request("may", { action: "radio_confirm", proposalId: crypto.randomUUID() });
  const conversation = channel.request("muc", { action: "talk" });
  const [confirmation, talk] = messages;
  if (!confirmation || !talk) throw new Error("Missing requests");
  channel.receive({ type: "npc:replied", requestId: confirmation.requestId, reply, error: "unavailable" });
  await expect(trip).rejects.toThrow("unavailable");
  channel.receive({ type: "npc:replied", requestId: talk.requestId, reply });
  expect(await conversation).toEqual(reply);
});
