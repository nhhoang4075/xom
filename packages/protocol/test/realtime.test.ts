import { describe, expect, test } from "bun:test";
import {
  decodeClientMessage,
  decodeServerMessage,
  encodeClientMessage,
  encodeMessage,
  encodeServerMessage,
} from "../src/codec.ts";
import { clientExamples, serverExamples } from "../src/examples.ts";
import { ClientMessage, messageDefs, ServerMessage } from "../src/realtime/index.ts";

const examples: Record<string, Record<string, unknown>> = { ...clientExamples, ...serverExamples };

/** Động từ mệnh lệnh cho phép ở message client gửi. */
const IMPERATIVE = new Set([
  "ping",
  "join",
  "leave",
  "move",
  "view",
  "set",
  "send",
  "lock",
  "unlock",
  "knock",
  "cancel_knock",
  "answer",
  "renew",
  "start",
  "stop",
  "confirm",
  "set_state",
]);
/** Danh từ trạng thái cho phép ở message server gửi (ngoài dạng quá khứ -ed / bất quy tắc). */
const NOUNS = new Set([
  "pong",
  "closing",
  "snapshot",
  "delta",
  "message",
  "history",
  "check",
  "state",
  "starting",
]);
const IRREGULAR_PAST = new Set(["left", "sent", "shown", "given"]);
const BANNED = /\b(room|player|event|session|chunk|pomodoro|state_delta)\b/;

describe("tên message", () => {
  test("type theo entity:verb, snake_case, không trùng", () => {
    const seen = new Set<string>();
    for (const d of messageDefs) {
      expect(d.type).toMatch(/^[a-z]+(?:_[a-z]+)*:[a-z]+(?:_[a-z]+)*$/);
      expect(d.type.replace(":", " ")).not.toMatch(BANNED);
      expect(seen.has(d.type)).toBe(false);
      seen.add(d.type);
    }
  });
  test("C→S dùng động từ mệnh lệnh, S→C dùng quá khứ hoặc danh từ trạng thái", () => {
    for (const d of messageDefs) {
      const verb = d.type.split(":")[1] as string;
      if (d.direction === "c2s")
        expect({ type: d.type, ok: IMPERATIVE.has(verb) }).toEqual({ type: d.type, ok: true });
      else {
        const last = verb.split("_").at(-1) as string;
        const ok = last.endsWith("ed") || NOUNS.has(verb) || IRREGULAR_PAST.has(last);
        expect({ type: d.type, ok }).toEqual({ type: d.type, ok: true });
      }
    }
  });
  test("union ClientMessage/ServerMessage phủ đúng mọi message theo chiều", () => {
    const c: string[] = ClientMessage.options.map((o) => o.shape.type.value).sort();
    const s: string[] = ServerMessage.options.map((o) => o.shape.type.value).sort();
    expect(c).toEqual(
      messageDefs
        .filter((d) => d.direction === "c2s")
        .map((d) => d.type)
        .sort(),
    );
    expect(s).toEqual(
      messageDefs
        .filter((d) => d.direction === "s2c")
        .map((d) => d.type)
        .sort(),
    );
  });
  test("mọi C→S có giới hạn tần suất; message ack có clientMsgId", () => {
    for (const d of messageDefs.filter((x) => x.direction === "c2s")) {
      expect(d.rate).toBeDefined();
      if (d.ack) expect(Object.keys(d.schema.shape)).toContain("clientMsgId");
    }
  });
});

describe("ví dụ hợp lệ", () => {
  test("mỗi message có đúng một ví dụ", () => {
    expect(Object.keys(examples).sort()).toEqual(messageDefs.map((d) => d.type).sort());
  });
  for (const d of messageDefs) {
    test(`${d.type}: parse được và MessagePack khứ hồi`, () => {
      const ex = examples[d.type];
      expect(d.schema.safeParse(ex).success).toBe(true);
      if (d.direction === "c2s") {
        const bytes = encodeClientMessage(ex as ClientMessage);
        const back = decodeClientMessage(bytes);
        expect(back).toEqual({ ok: true, message: ClientMessage.parse(ex) });
      } else {
        const bytes = encodeServerMessage(ex as ServerMessage);
        const back = decodeServerMessage(bytes);
        expect(back).toEqual({ ok: true, message: ServerMessage.parse(ex) });
      }
    });
  }
});

describe("ví dụ không hợp lệ bị từ chối", () => {
  for (const d of messageDefs) {
    test(`${d.type}: thiếu trường bắt buộc, sai type`, () => {
      const ex = examples[d.type] as Record<string, unknown>;
      const union = d.direction === "c2s" ? ClientMessage : ServerMessage;
      expect(union.safeParse({ ...ex, type: "nope:nope" }).success).toBe(false);
      const { type: _t, ...noType } = ex;
      expect(union.safeParse(noType).success).toBe(false);
      for (const [key, field] of Object.entries(d.schema.shape)) {
        if (
          key === "type" ||
          (field as { safeParse: (v: unknown) => { success: boolean } }).safeParse(undefined).success
        )
          continue;
        const { [key]: _drop, ...rest } = ex;
        expect({ key, ok: d.schema.safeParse(rest).success }).toEqual({ key, ok: false });
      }
    });
  }
  const bad: [string, Record<string, unknown>][] = [
    ["avatar:move dx ngoài -1..1", { ...clientExamples["avatar:move"], dx: 2 }],
    ["avatar:move seq 0", { ...clientExamples["avatar:move"], seq: 0 }],
    ["avatar:move gửi toạ độ thay vì hướng", { type: "avatar:move", seq: 1, x: 10, y: 10 }],
    ["chat:send text rỗng", { ...clientExamples["chat:send"], text: "   " }],
    ["chat:send text quá dài", { ...clientExamples["chat:send"], text: "a".repeat(2001) }],
    ["zone:knock zoneId không phải UUIDv7", { ...clientExamples["zone:knock"], zoneId: "123" }],
    ["space:join protocolVersion 0", { ...clientExamples["space:join"], protocolVersion: 0 }],
    ["presence:set offline", { type: "presence:set", state: "offline" }],
    ["rhythm:start nhịp free", { ...clientExamples["rhythm:start"], rhythm: "free" }],
    ["focus:start nhịp lạ", { ...clientExamples["focus:start"], rhythm: "pomodoro" }],
    ["camera:view zoom lạ", { ...clientExamples["camera:view"], zoomLevel: "huge" }],
    ["item:set_state function lạ", { ...clientExamples["item:set_state"], state: { function: "sofa" } }],
  ];
  for (const [name, msg] of bad) test(name, () => expect(ClientMessage.safeParse(msg).success).toBe(false));
  test("avatars:delta tuple thiếu phần tử", () => {
    expect(
      ServerMessage.safeParse({ ...serverExamples["avatars:delta"], avatars: [[3, 400, 256, 6]] }).success,
    ).toBe(false);
  });
  test("chat:history quá 50 tin", () => {
    const h = serverExamples["chat:history"];
    expect(ServerMessage.safeParse({ ...h, chatMessages: Array(51).fill(h.chatMessages[0]) }).success).toBe(
      false,
    );
  });
});

describe("codec", () => {
  test("bytes không phải MessagePack", () => {
    expect(decodeClientMessage(new Uint8Array([0xc1])).ok).toBe(false);
  });
  test("frame quá lớn bị từ chối trước khi decode", () => {
    const r = decodeClientMessage(encodeMessage({ type: "chat:send", text: "a".repeat(5000) }));
    expect(r).toEqual({ ok: false, reason: "too_large" });
  });
  test("message sai trả về type để gateway gửi message:rejected", () => {
    const r = decodeClientMessage(encodeMessage({ type: "avatar:move", seq: -1, dx: 0, dy: 0 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.type).toBe("avatar:move");
  });
  test("encode từ chối message sai khi validate", () => {
    expect(() => encodeServerMessage({ type: "zone:left" } as never)).toThrow();
  });
  test("avatars:delta gộp gọn: 50 avatar < 600 byte", () => {
    const avatars = Array.from(
      { length: 50 },
      (_, i) => [i, 1000 + i * 7, 2000 + i * 3, 4, 100 + i] as [number, number, number, number, number],
    );
    const bytes = encodeServerMessage(
      { type: "avatars:delta", tick: 123456, t: 1_792_224_000_000, avatars },
      { validate: false },
    );
    expect(bytes.byteLength).toBeLessThan(600);
  });
});
