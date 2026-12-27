import { describe, expect, test } from "bun:test";
import type { MediaMicrophoneMute, MediaProvider } from "@xom/core/ports/media";
import type { Role } from "@xom/core/rules";
import { Conn } from "#src/connection.ts";
import { createMessageHandler, type MessageHandlerDeps } from "#src/message-handler.ts";
import type { SpaceRuntime } from "#src/space-registry.ts";

function setup(roles: Record<string, Role>, zones: Record<string, string | null>) {
  const conns = new Map<string, Conn>();
  const muted: MediaMicrophoneMute[] = [];
  const sent: { userId: string; message: unknown }[] = [];
  const rejected: { userId: string; refType: string; code: string }[] = [];
  const sim = {
    avatarOf: (userId: string) =>
      roles[userId] ? { userId, human: true, zoneId: zones[userId] ?? null } : undefined,
    roleOf: (userId: string) => roles[userId],
  };
  const runtime = { spaceId: "space-1", sim, conns } as unknown as SpaceRuntime;
  const sender = new Conn("sender", "space-1", "guest", 0);
  sender.state = "joined";
  sender.runtime = runtime;
  const target = new Conn("target", "space-1", "admin", 0);
  target.state = "joined";
  target.runtime = runtime;
  conns.set(sender.userId, sender);
  conns.set(target.userId, target);

  const db = {
    select: () => ({ from: () => ({ where: async () => [] }) }),
  };
  const media = {
    async muteMicrophone(value: MediaMicrophoneMute) {
      muted.push(value);
    },
  } as MediaProvider;
  const handle = createMessageHandler({
    db: db as unknown as MessageHandlerDeps["db"],
    log: { info() {}, warn() {}, error() {} },
    now: () => 100,
    dedup: { get: () => undefined } as unknown as MessageHandlerDeps["dedup"],
    runtimes: { ready: new Map() } as unknown as MessageHandlerDeps["runtimes"],
    mediaGrants: {} as MessageHandlerDeps["mediaGrants"],
    media,
    presenceWriter: {} as MessageHandlerDeps["presenceWriter"],
    sendTo: (conn, message) => sent.push({ userId: conn.userId, message }),
    reject: (conn, refType, code) => rejected.push({ userId: conn.userId, refType, code }),
    closeConn: () => {},
  });

  return { handle, sender, muted, sent, rejected };
}

describe("mute another person's microphone", () => {
  test("uses World roles and the target's current media room, then notifies only the target", async () => {
    const t = setup({ sender: "owner", target: "member" }, { sender: null, target: "zone-a" });

    await t.handle(t.sender, { type: "media:mute_member", userId: "target" });

    expect(t.muted).toEqual([{ mediaRoom: "zone-zone-a", identity: "target" }]);
    expect(t.sent).toEqual([{ userId: "target", message: { type: "media:muted", byUserId: "sender" } }]);
    expect(t.rejected).toEqual([]);
  });

  test("rejects a member who has no live event in the target's zone", async () => {
    const t = setup({ sender: "member", target: "guest" }, { sender: null, target: "zone-a" });

    await t.handle(t.sender, { type: "media:mute_member", userId: "target" });

    expect(t.muted).toEqual([]);
    expect(t.sent).toEqual([]);
    expect(t.rejected).toEqual([{ userId: "sender", refType: "media:mute_member", code: "forbidden" }]);
  });
});
