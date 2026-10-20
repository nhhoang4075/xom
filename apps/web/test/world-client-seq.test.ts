import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  decodeClientMessage,
  encodeServerMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from "@xom/protocol";
import { api } from "#src/lib/api/endpoints.ts";
import { WorldClient } from "#src/lib/world/client.ts";

const SPACE_ID = "0198a000-0000-7000-8000-0000000000c3";
const ME = "0198a000-0000-7000-8000-0000000000a1";

/** Socket giả: ghi lại frame client gửi và cho test đẩy frame server xuống. */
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

function snapshotWithLastSeq(lastSeq: number, resumed: boolean): ServerMessage {
  return {
    type: "space:snapshot",
    spaceId: SPACE_ID,
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: ME, shortId: 1, role: "owner", resumed, lastSeq, focusSession: null },
    spaceLevel: 1,
    avatars: [],
    zones: [],
    areas: [],
    spaceItems: [],
    activeMeetups: [],
  } as ServerMessage;
}

/** Chờ `start()` xin token (giả) xong và socket được tạo. */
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

/** Mở socket, join, nhận snapshot với `self.lastSeq` cho trước. */
async function joinWithSnapshot(lastSeq: number, resumed = false): Promise<FakeSocket> {
  client = new WorldClient(SPACE_ID, { onMessage: () => {}, onStatus: () => {} });
  client.start();
  await waitForSocket(1);
  const ws = FakeSocket.instances.at(-1);
  if (!ws) throw new Error("socket chưa được tạo");
  ws.readyState = FakeSocket.OPEN;
  ws.onopen?.();
  ws.onmessage?.({ data: serverFrame(snapshotWithLastSeq(lastSeq, resumed)) });
  return ws;
}

function lastSentMoveSeq(ws: FakeSocket): number {
  const frame = ws.sent.at(-1);
  if (!frame) throw new Error("chưa gửi frame nào");
  const r = decodeClientMessage(frame);
  if (!r.ok || r.message.type !== "avatar:move") throw new Error("frame cuối không phải avatar:move");
  return r.message.seq;
}

describe("WorldClient seq sau snapshot (spec/04 §2, §3)", () => {
  test("nối lại kịp: move kế tiếp có seq = snapshot.self.lastSeq + 1", async () => {
    const N = 42;
    const ws = await joinWithSnapshot(N, true);
    client?.move(1, 0);
    expect(lastSentMoveSeq(ws)).toBe(N + 1);
  });

  test("seq tiếp tục tăng sau nhiều move liên tiếp", async () => {
    const N = 7;
    const ws = await joinWithSnapshot(N);
    client?.move(1, 0);
    client?.move(0, 1);
    expect(lastSentMoveSeq(ws)).toBe(N + 2);
  });

  test("kết nối lại (snapshot mới) đặt seq theo lastSeq của server, không về 0", async () => {
    const N = 10;
    const first = await joinWithSnapshot(N);
    client?.move(1, 0);
    expect(lastSentMoveSeq(first)).toBe(N + 1);
    // Rớt mạch: socket đóng, client tự nối lại.
    first.readyState = 3;
    first.onclose?.();
    await waitForSocket(2);
    const second = FakeSocket.instances[1];
    if (!second) throw new Error("không có socket thứ hai");
    await waitForSocket(2);
    second.readyState = FakeSocket.OPEN;
    second.onopen?.();
    second.onmessage?.({ data: serverFrame(snapshotWithLastSeq(N + 1, true)) });
    client?.move(0, -1);
    expect(lastSentMoveSeq(second)).toBe(N + 2);
  });
});
