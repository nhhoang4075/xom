import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  decodeClientMessage,
  encodeServerMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from "@xom/protocol";
import { api } from "#src/lib/api/endpoints.ts";
import { WorldClient, type WorldClientEvents } from "#src/lib/world/client.ts";
import { WorldModel } from "#src/lib/world/model.ts";

const SPACE_ID = "0198a000-0000-7000-8000-0000000000c3";
const ME = "0198a000-0000-7000-8000-0000000000a1";
const OTHER_USER = "0198a000-0000-7000-8000-0000000000b2";

class FakeSocket {
  static OPEN = 1;
  static instances: FakeSocket[] = [];
  readyState = 0;
  binaryType = "blob";
  sent: Uint8Array[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  send(bytes: Uint8Array): void {
    this.sent.push(bytes);
  }
  close(): void {
    this.readyState = 3;
  }
}

function serverFrame(msg: ServerMessage): ArrayBuffer {
  const bytes = encodeServerMessage(msg);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function snapshot(): ServerMessage {
  return {
    type: "space:snapshot",
    spaceId: SPACE_ID,
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: ME, shortId: 1, role: "owner", resumed: false, focusSession: null },
    spaceLevel: 1,
    avatars: [],
    zones: [],
    areas: [],
    spaceItems: [],
    activeMeetups: [],
  } as ServerMessage;
}

async function waitForSocket(count: number): Promise<void> {
  for (let i = 0; i < 200 && FakeSocket.instances.length < count; i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

const realConnectionToken = api.connectionToken;
const realWebSocket = globalThis.WebSocket;
let client: WorldClient | undefined;

beforeEach(() => {
  FakeSocket.instances = [];
  (api as { connectionToken: unknown }).connectionToken = async () => ({
    worldUrl: "wss://world.test/ws",
    connectionToken: "tok",
  });
  (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
});

afterEach(() => {
  client?.stop();
  client = undefined;
  (api as { connectionToken: unknown }).connectionToken = realConnectionToken;
  (globalThis as { WebSocket: unknown }).WebSocket = realWebSocket;
});

async function joinWithSnapshot(events: Partial<WorldClientEvents> = {}): Promise<FakeSocket> {
  client = new WorldClient(SPACE_ID, {
    onMessage: () => {},
    onPong: () => {},
    onStatus: () => {},
    ...events,
  });
  client.start();
  await waitForSocket(1);
  const ws = FakeSocket.instances.at(-1);
  if (!ws) throw new Error("socket was not created");
  ws.readyState = FakeSocket.OPEN;
  ws.onopen?.();
  ws.onmessage?.({ data: serverFrame(snapshot()) });
  return ws;
}

function sentMessages(ws: FakeSocket) {
  return ws.sent.map((frame) => {
    const r = decodeClientMessage(frame);
    if (!r.ok) throw new Error("undecodable client frame");
    return r.message;
  });
}

describe("WorldClient presence (spec/04 §7)", () => {
  test("a rate rejection retries the latest intent without an ack id", async () => {
    const ws = await joinWithSnapshot();
    client?.setPresence("busy");
    ws.onmessage?.({
      data: serverFrame({
        type: "message:rejected",
        refType: "presence:set",
        code: "rate_limited",
        retryAfterMs: 100,
      }),
    });
    const changes = () => sentMessages(ws).filter((m) => m.type === "presence:set");
    expect(changes()).toHaveLength(1);
    await Bun.sleep(1100);
    expect(changes().map((m) => m.state)).toEqual(["busy", "busy"]);
    expect(client?.pendingAckCount).toBe(0);
  });

  test("manual presence shares the idle rate limit, keeps the latest choice and needs no ack", async () => {
    const ws = await joinWithSnapshot();
    const changes = () => sentMessages(ws).filter((m) => m.type === "presence:set");
    client?.setPresence("online");
    client?.setPresence("busy");
    client?.setPresence("online");
    client?.setPresence("busy");
    expect(changes()).toEqual([{ type: "presence:set", state: "online" }]);
    await Bun.sleep(1100);
    expect(changes()).toEqual([
      { type: "presence:set", state: "online" },
      { type: "presence:set", state: "busy" },
    ]);
    expect(client?.pendingAckCount).toBe(0);
  });
});

describe("WorldClient tick tagging and clock sync (spec/04 §2, §3)", () => {
  test("dispatches meetup RSVP count updates to the page", async () => {
    const received: ServerMessage[] = [];
    const ws = await joinWithSnapshot({ onMessage: (message) => received.push(message) });
    received.length = 0;
    const update: ServerMessage = {
      type: "meetup:rsvp_changed",
      meetupId: "0198a000-0000-7000-8000-0000000000d4",
      counts: { yes: 2, maybe: 1, no: 0 },
    };

    ws.onmessage?.({ data: serverFrame(update) });

    expect(received).toEqual([update]);
  });

  test("move sends avatar:move tagged with the given tick and no seq", async () => {
    const ws = await joinWithSnapshot();
    expect(client?.move(42, 1, 0)).toBe(true);
    const move = sentMessages(ws).at(-1);
    expect(move).toEqual({ type: "avatar:move", tick: 42, dx: 1, dy: 0 });
  });

  test("move returns false while the socket is not open", () => {
    client = new WorldClient(SPACE_ID, { onMessage: () => {}, onPong: () => {}, onStatus: () => {} });
    expect(client.move(1, 1, 0)).toBe(false);
    expect(client.unstuck()).toBe(false);
  });

  test("a reconnect socket discards movement from before its snapshot", async () => {
    const first = await joinWithSnapshot();
    first.readyState = 3;
    first.onclose?.();
    await waitForSocket(2);
    const second = FakeSocket.instances[1];
    if (!second) throw new Error("reconnect socket missing");
    second.readyState = FakeSocket.OPEN;
    second.onopen?.();
    expect(client?.move(754, 1, 0)).toBe(false);
    second.onmessage?.({ data: serverFrame(snapshot()) });
    expect(sentMessages(second).some((message) => message.type === "avatar:move")).toBe(false);
  });

  test("unstuck sends server intent with a client message id", async () => {
    const ws = await joinWithSnapshot();
    expect(client?.unstuck()).toBe(true);
    const message = sentMessages(ws).at(-1);
    expect(message?.type).toBe("avatar:unstuck");
    if (message?.type === "avatar:unstuck")
      expect(message.clientMsgId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
  });

  test("unstuck uses a supplied client message id for response correlation", async () => {
    const ws = await joinWithSnapshot();
    const clientMsgId = "0198a000-0000-7000-8000-0000000000c4";
    expect(client?.unstuck(clientMsgId)).toBe(true);
    expect(sentMessages(ws).at(-1)).toEqual({ type: "avatar:unstuck", clientMsgId });
  });

  test("dm sends chat:send with the direct channel and recipient", async () => {
    const ws = await joinWithSnapshot();
    const chatImageIds = [Bun.randomUUIDv7(), Bun.randomUUIDv7()];
    expect(client?.dm(OTHER_USER, "Hello", "client-dm-1", chatImageIds)).toBe(true);

    expect(sentMessages(ws).at(-1)).toEqual({
      type: "chat:send",
      clientMsgId: "client-dm-1",
      channel: "dm",
      toUserId: OTHER_USER,
      text: "Hello",
      chatImageIds,
    });
  });

  test("space and zone chat preserve ordered attachment ID lists", async () => {
    const ws = await joinWithSnapshot();
    const fileIds = Array.from({ length: 5 }, () => Bun.randomUUIDv7());
    expect(client?.chat("space", "", [], false, fileIds)).not.toBeNull();
    expect(sentMessages(ws).at(-1)).toMatchObject({ channel: "space", text: "", fileIds });

    const chatImageIds = [Bun.randomUUIDv7(), Bun.randomUUIDv7()];
    expect(client?.chat("zone", "Room images", [], false, [], chatImageIds)).not.toBeNull();
    expect(sentMessages(ws).at(-1)).toMatchObject({ channel: "zone", chatImageIds });
  });

  test("a ping goes out when the socket opens, with an integer clientT", async () => {
    const ws = await joinWithSnapshot();
    const messages = sentMessages(ws);
    expect(messages[0]?.type).toBe("space:join");
    const ping = messages[1];
    expect(ping?.type).toBe("connection:ping");
    if (ping?.type === "connection:ping") expect(Number.isInteger(ping.clientT)).toBe(true);
  });

  test("the ping timer starts when the socket opens, not when it is created", async () => {
    const realSetInterval = globalThis.setInterval;
    const pingTimers: number[] = [];
    let opened = false;
    const openedAtRegistration: boolean[] = [];
    (globalThis as { setInterval: unknown }).setInterval = ((handler: () => void, ms?: number) => {
      pingTimers.push(ms ?? 0);
      openedAtRegistration.push(opened);
      return realSetInterval(handler, ms);
    }) as typeof setInterval;
    try {
      client = new WorldClient(SPACE_ID, { onMessage: () => {}, onPong: () => {}, onStatus: () => {} });
      client.start();
      await waitForSocket(1);
      const ws = FakeSocket.instances.at(-1);
      if (!ws) throw new Error("socket was not created");
      expect(pingTimers).toEqual([]);
      ws.readyState = FakeSocket.OPEN;
      opened = true;
      ws.onopen?.();
      expect(pingTimers).toEqual([1000]);
      expect(openedAtRegistration).toEqual([true]);
      expect(sentMessages(ws).filter((m) => m.type === "connection:ping")).toHaveLength(1);
    } finally {
      (globalThis as { setInterval: unknown }).setInterval = realSetInterval;
    }
  });

  test("a pong is passed to onPong with the receive time and not to onMessage", async () => {
    const pongs: { clientT: number; late: number }[] = [];
    const messages: string[] = [];
    const ws = await joinWithSnapshot({
      onMessage: (m) => messages.push(m.type),
      onPong: (pong) => pongs.push({ clientT: pong.clientT, late: pong.late }),
    });
    ws.onmessage?.({
      data: serverFrame({ type: "connection:pong", clientT: 5, t: 100, tick: 3, late: 2 } as ServerMessage),
    });
    expect(pongs).toEqual([{ clientT: 5, late: 2 }]);
    expect(messages).not.toContain("connection:pong");
  });
});

describe("WorldClient close reason (spec/04 §2)", () => {
  test.each(["removed", "banned", "protocol_mismatch", "replaced"] as const)(
    "passes %s on as the closed detail",
    async (reason) => {
      const statuses: [string, string | undefined][] = [];
      const ws = await joinWithSnapshot({ onStatus: (status, detail) => statuses.push([status, detail]) });
      ws.onmessage?.({ data: serverFrame({ type: "connection:closing", reason, retryable: false }) });
      ws.readyState = 3;
      ws.onclose?.();
      expect(statuses.at(-1)).toEqual(["closed", reason]);
    },
  );
});

describe("WorldClient ack queue, resend and stop (spec/04 §2, §4)", () => {
  test("rejects an oversized encoded chat before adding it to the ack queue", () => {
    client = new WorldClient(SPACE_ID, { onMessage: () => {}, onPong: () => {}, onStatus: () => {} });
    expect(client.chat("space", "語".repeat(1500))).toBeNull();
    expect(client.pendingAckCount).toBe(0);
  });

  test("resends unacked messages after 5 seconds and clears on message:acked", async () => {
    let clock = 1_000;
    client = new WorldClient(
      SPACE_ID,
      { onMessage: () => {}, onPong: () => {}, onStatus: () => {} },
      { now: () => clock },
    );
    client.start();
    await waitForSocket(1);
    const ws = FakeSocket.instances.at(-1);
    if (!ws) throw new Error("socket missing");
    ws.readyState = FakeSocket.OPEN;
    ws.onopen?.();
    ws.onmessage?.({ data: serverFrame(snapshot()) });

    const cid = client.chat("space", "Hello @member", [OTHER_USER]);
    if (!cid) throw new Error("small chat frame was rejected");
    expect(client.pendingAckCount).toBe(1);
    expect(sentMessages(ws).filter((m) => m.type === "chat:send")).toHaveLength(1);

    clock += 4_999;
    client.flushDueAcks();
    expect(sentMessages(ws).filter((m) => m.type === "chat:send")).toHaveLength(1);

    clock += 1;
    client.flushDueAcks();
    const sentChats = sentMessages(ws).filter((m) => m.type === "chat:send");
    expect(sentChats).toHaveLength(2);
    expect(sentChats[1]).toMatchObject({ type: "chat:send", clientMsgId: cid, mentions: [OTHER_USER] });

    ws.onmessage?.({ data: serverFrame({ type: "message:acked", clientMsgId: cid, refId: "m1", t: 2 }) });
    expect(client.pendingAckCount).toBe(0);

    clock += 10_000;
    client.flushDueAcks();
    expect(sentMessages(ws).filter((m) => m.type === "chat:send")).toHaveLength(2);
  });

  test("queues ackable messages while disconnected and resends them after reconnect snapshot", async () => {
    const ws1 = await joinWithSnapshot();
    const cid = client?.lockZone();
    expect(client?.pendingAckCount).toBe(1);

    ws1.readyState = 3;
    ws1.onclose?.();
    await waitForSocket(2);
    const ws2 = FakeSocket.instances.at(-1);
    if (!ws2) throw new Error("reconnect socket missing");
    ws2.readyState = FakeSocket.OPEN;
    ws2.onopen?.();
    ws2.onmessage?.({ data: serverFrame(snapshot()) });

    const resent = sentMessages(ws2).filter((m) => m.type === "zone:lock");
    expect(resent).toHaveLength(1);
    expect(resent[0]?.type === "zone:lock" ? resent[0].clientMsgId : undefined).toBe(cid);
  });

  test("unstuck goes through the ack queue and is resent until acked", async () => {
    let clock = 1_000;
    client = new WorldClient(
      SPACE_ID,
      { onMessage: () => {}, onPong: () => {}, onStatus: () => {} },
      { now: () => clock },
    );
    client.start();
    await waitForSocket(1);
    const ws = FakeSocket.instances.at(-1);
    if (!ws) throw new Error("socket missing");
    ws.readyState = FakeSocket.OPEN;
    ws.onopen?.();
    ws.onmessage?.({ data: serverFrame(snapshot()) });

    const clientMsgId = "0198a000-0000-7000-8000-0000000000c5";
    expect(client.unstuck(clientMsgId)).toBe(true);
    expect(client.pendingAckCount).toBe(1);

    clock += 5_000;
    client.flushDueAcks();
    expect(sentMessages(ws).filter((m) => m.type === "avatar:unstuck")).toEqual([
      { type: "avatar:unstuck", clientMsgId },
      { type: "avatar:unstuck", clientMsgId },
    ]);

    ws.onmessage?.({ data: serverFrame({ type: "message:acked", clientMsgId, refId: "u1", t: 2 }) });
    expect(client.pendingAckCount).toBe(0);
  });

  test("unstuck pending at a disconnect is resent after the reconnect snapshot", async () => {
    const ws1 = await joinWithSnapshot();
    const clientMsgId = "0198a000-0000-7000-8000-0000000000c6";
    expect(client?.unstuck(clientMsgId)).toBe(true);

    ws1.readyState = 3;
    ws1.onclose?.();
    await waitForSocket(2);
    const ws2 = FakeSocket.instances.at(-1);
    if (!ws2) throw new Error("reconnect socket missing");
    ws2.readyState = FakeSocket.OPEN;
    ws2.onopen?.();
    ws2.onmessage?.({ data: serverFrame(snapshot()) });

    expect(sentMessages(ws2).filter((m) => m.type === "avatar:unstuck")).toEqual([
      { type: "avatar:unstuck", clientMsgId },
    ]);
  });

  test("stop sends space:leave once even if called twice", async () => {
    const ws = await joinWithSnapshot();
    client?.stop();
    client?.stop();
    expect(sentMessages(ws).filter((m) => m.type === "space:leave")).toHaveLength(1);
  });

  test("pausing the socket for Focus does not send an explicit space leave", async () => {
    const ws = await joinWithSnapshot();
    client?.stop({ leave: false });
    client?.stop();
    expect(sentMessages(ws).some((m) => m.type === "space:leave")).toBe(false);
  });

  test("starts a new connection after pagehide stops the client for bfcache", async () => {
    const ws1 = await joinWithSnapshot();
    const clientMsgId = client?.chat("space", "gửi sau khi quay lại");
    if (!clientMsgId) throw new Error("small chat frame was rejected");
    client?.stop();
    expect(client?.pendingAckCount).toBe(1);

    client?.start();
    await waitForSocket(2);
    const ws2 = FakeSocket.instances.at(-1);
    if (!ws2) throw new Error("resumed socket is missing");
    ws2.readyState = FakeSocket.OPEN;
    ws2.onopen?.();
    ws2.onmessage?.({ data: serverFrame(snapshot()) });

    expect(sentMessages(ws1).some((message) => message.type === "space:leave")).toBe(true);
    const resent = sentMessages(ws2).find((message) => message.type === "chat:send");
    expect(resent?.type === "chat:send" ? resent.clientMsgId : undefined).toBe(clientMsgId);
  });
});

describe("F-MED-11 recorder messages over the world socket", () => {
  const item = { zoneId: Bun.randomUUIDv7(), spaceItemId: Bun.randomUUIDv7() };
  const recording = {
    recordingId: Bun.randomUUIDv7(),
    status: "recording" as const,
    byUserId: OTHER_USER,
    startedAt: 1000,
  };
  const prompt = {
    type: "recorder:consent_requested" as const,
    ...item,
    recordingId: recording.recordingId,
    byUserId: OTHER_USER,
    t: 1000,
    expiresAt: 61000,
  };
  const live = { type: "recorder:state" as const, ...item, recording, reason: null, t: 1000 };
  const receive = (ws: FakeSocket, msg: ServerMessage) => ws.onmessage?.({ data: serverFrame(msg) });
  test("request and stop send their exact ackable frames with UUID client message IDs", async () => {
    const ws = await joinWithSnapshot();
    const requestId = client?.requestRecording(item.spaceItemId);
    const stopId = client?.stopRecording(item.spaceItemId);
    if (!requestId || !stopId) throw new Error("Recorder actions did not return client message IDs");
    expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(stopId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(sentMessages(ws).slice(-2)).toEqual([
      { type: "recorder:request", clientMsgId: requestId, spaceItemId: item.spaceItemId },
      { type: "recorder:stop", clientMsgId: stopId, spaceItemId: item.spaceItemId },
    ]);
    expect(client?.pendingAckCount).toBe(2);
  });
  test("a refusal is acknowledged and clearing the pending recorder removes its prompt", async () => {
    const model = new WorldModel();
    const ws = await joinWithSnapshot({ onMessage: (msg) => model.apply(msg, 1) });
    receive(ws, { ...live, recording: { ...recording, status: "pending", startedAt: null } });
    receive(ws, prompt);
    expect(model.recordingPrompt).toMatchObject(prompt);
    expect(client?.answerRecording(prompt.recordingId, false)).toBe(true);
    const sent = sentMessages(ws).at(-1);
    if (sent?.type !== "recorder:consent") throw new Error("Missing answer");
    expect(sent).toMatchObject({ recordingId: recording.recordingId, accept: false });
    expect(client?.pendingAckCount).toBe(1);
    receive(ws, {
      type: "message:acked",
      clientMsgId: sent.clientMsgId,
      refId: recording.recordingId,
      t: 1001,
    });
    receive(ws, { ...live, recording: null, reason: "declined", t: 1002 });
    expect(client?.pendingAckCount).toBe(0);
    expect(model.recorders.size).toBe(0);
    expect(model.recordingPrompt).toBeNull();
  });
  test("late entry needs an explicit answer and a reconnect replaces live state without granting entry", async () => {
    const model = new WorldModel();
    const ws = await joinWithSnapshot({ onMessage: (msg) => model.apply(msg, 1) });
    receive(ws, live);
    receive(ws, { type: "zone:blocked", reason: "recording", zoneId: item.zoneId, canKnock: false, t: 1001 });
    expect(model.blocked?.canKnock).toBe(false);
    expect(model.recordingPrompt).toBeNull();
    receive(ws, prompt);
    expect(model.recordingPrompt?.recordingId).toBe(recording.recordingId);
    expect(sentMessages(ws).some((msg) => msg.type === "recorder:consent")).toBe(false);
    ws.readyState = 3;
    ws.onclose?.();
    expect(client?.answerRecording(recording.recordingId, true)).toBe(false);
    await waitForSocket(2);
    const next = FakeSocket.instances.at(-1)!;
    next.readyState = 1;
    next.onopen?.();
    const reconnect = snapshot();
    if (reconnect.type !== "space:snapshot") throw new Error("Expected snapshot");
    receive(next, { ...reconnect, recorders: [{ ...item, recording }] });
    expect(model.recordingPrompt).toBeNull();
    expect(model.recorders.get(item.spaceItemId)?.recording.status).toBe("recording");
    expect(sentMessages(next).some((msg) => msg.type === "recorder:consent")).toBe(false);
    receive(next, prompt);
    expect(client?.answerRecording(recording.recordingId, true)).toBe(true);
    expect(sentMessages(next).at(-1)).toMatchObject({
      type: "recorder:consent",
      recordingId: recording.recordingId,
      accept: true,
    });
    expect(model.selfZoneId).toBeNull();
    receive(next, snapshot());
    expect(model.recordingPrompt).toBeNull();
    expect(model.recorders.size).toBe(0);
  });
});
