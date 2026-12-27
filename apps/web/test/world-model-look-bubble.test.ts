import { describe, expect, test } from "bun:test";
import { type Look, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { mediaWorldSource } from "#src/lib/media/world-source.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";
const YOU = "0198a000-0000-7000-8000-0000000000b2";

const LOOK_A: Look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};
const LOOK_B: Look = { ...LOOK_A, outfit: { itemKey: "outfit_02", variant: "03" }, hair: null };

function avatar(userId: string, shortId: number, look: Look) {
  return {
    userId,
    shortId,
    handle: `u${shortId}`,
    displayName: `Người ${shortId}`,
    look,
    x: 100 * shortId,
    y: 100,
    elevation: 0,
    dir: "down" as const,
    moving: false,
    presence: { state: "online" as const, activity: null },
    zoneId: null,
  };
}

const snapshot = (): ServerMessage =>
  ({
    type: "space:snapshot",
    spaceId: "s",
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: ME, shortId: 1, role: "owner", resumed: false, focusSession: null },
    spaceLevel: 1,
    avatars: [avatar(ME, 1, LOOK_A), avatar(YOU, 2, LOOK_A)],
    zones: [],
    areas: [],
    spaceItems: [],
    activeMeetups: [],
  }) as ServerMessage;

const chat = (id: string, senderId: string, channel: "space" | "zone" | "dm", text: string) =>
  ({
    type: "chat:message",
    chatMessage: {
      chatMessageId: id,
      channel,
      spaceId: "s",
      zoneId: null,
      senderId,
      toUserId: channel === "dm" ? ME : null,
      text,
      mentions: [],
      mentionAll: false,
      fileIds: [],
      chatImageIds: [],
      t: 1,
    },
  }) as ServerMessage;

describe("look in the client model", () => {
  test("the look comes with the snapshot and with avatar:joined", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    expect(m.byUser(YOU)?.look).toEqual(LOOK_A);
    m.apply(
      {
        type: "avatar:joined",
        avatar: avatar("0198a000-0000-7000-8000-0000000000c3", 3, LOOK_B),
      } as ServerMessage,
      0,
    );
    expect(m.avatars.get(3)?.look).toEqual(LOOK_B);
  });
  test("avatar:look_changed replaces the look of that user only", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    const mine = m.self?.look;
    m.apply({ type: "avatar:look_changed", userId: YOU, look: LOOK_B, t: 5 } as ServerMessage, 0);
    expect(m.byUser(YOU)?.look).toEqual(LOOK_B);
    expect(m.self?.look).toBe(mine);
  });
  test("media:publishing_changed reaches the media world source; a missing field means off", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    const source = mediaWorldSource(m, () => 0);
    expect(source.otherAvatars().map((a) => a.publishing)).toEqual([false]);
    m.apply({ type: "media:publishing_changed", userId: YOU, publishing: true, t: 5 } as ServerMessage, 0);
    expect(source.otherAvatars().map((a) => a.publishing)).toEqual([true]);
    m.apply({ type: "media:publishing_changed", userId: YOU, publishing: false, t: 6 } as ServerMessage, 0);
    expect(source.otherAvatars().map((a) => a.publishing)).toEqual([false]);
  });
  test("the view source hands out the look, the walking flag, the presence and the zone", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply({ type: "media:publishing_changed", userId: YOU, publishing: true, t: 5 } as ServerMessage, 0);
    m.apply({ type: "avatars:delta", tick: 2, t: 2, avatars: [[2, 210, 100, 0, 4 | 1]] } as ServerMessage, 0);
    const avatars = [...worldViewSource(m).avatars(0)];
    const you = avatars.find((a) => a.userId === YOU);
    expect(avatars.map((a) => a.userId).sort()).toEqual([ME, YOU].sort());
    expect(you).toMatchObject({
      look: LOOK_A,
      walking: true,
      dir: "left",
      presence: "online",
      publishing: true,
      zoneId: null,
      bubble: null,
    });
  });
  test("far avatar deltas use the 8 px coordinate quantum from the realtime contract", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(
      {
        type: "avatars:delta",
        tick: 2,
        t: 2,
        avatars: [],
        farAvatars: [[2, 31, 13, 0, 4 | 2]],
      } as ServerMessage,
      200,
    );
    expect(m.byUser(YOU)).toMatchObject({
      toX: 31 * 8,
      toY: 13 * 8,
      dir: "right",
      moving: true,
      elevation: 0,
    });
  });
  test("the view source passes the focusing activity through and drops it when the session ends", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    const activity = () => [...worldViewSource(m).avatars(0)].find((a) => a.userId === YOU)?.activity;
    const change = (next: "focusing" | null, t: number) =>
      m.apply({ type: "presence:changed", userId: YOU, presence: { state: "online", activity: next }, t }, t);
    expect(activity()).toBeNull();
    change("focusing", 5);
    expect(activity()).toBe("focusing");
    change(null, 6);
    expect(activity()).toBeNull();
  });
});

describe("chat bubbles in the client model", () => {
  test("a space or zone message gives its sender a bubble stamped with the local arrival time", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(chat("a", YOU, "space", "xin chào"), 1234);
    m.apply(chat("b", ME, "zone", "họp nào"), 2000);
    expect(m.bubbles.get(YOU)).toEqual({ chatMessageId: "a", text: "xin chào", at: 1234 });
    expect(m.bubbles.get(ME)).toEqual({ chatMessageId: "b", text: "họp nào", at: 2000 });
    const you = [...worldViewSource(m).avatars(2000)].find((a) => a.userId === YOU);
    expect(you?.bubble).toEqual({ text: "xin chào", at: 1234 });
  });
  test("a newer message replaces the bubble", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(chat("a", YOU, "space", "một"), 100);
    m.apply(chat("b", YOU, "space", "hai"), 900);
    expect(m.bubbles.get(YOU)).toEqual({ chatMessageId: "b", text: "hai", at: 900 });
  });
  test("a direct message, a history replay and a repeated message make no bubble", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(chat("d", YOU, "dm", "riêng tư"), 10);
    expect(m.bubbles.size).toBe(0);
    m.apply(
      {
        type: "chat:history",
        chatMessages: [chat("h", YOU, "space", "cũ")],
        hasMore: false,
      } as unknown as ServerMessage,
      20,
    );
    expect(m.bubbles.size).toBe(0);
    m.apply(chat("a", YOU, "space", "một"), 100);
    m.apply(chat("a", YOU, "space", "một"), 5000);
    expect(m.bubbles.get(YOU)?.at).toBe(100);
  });
  test("removing the message, the sender leaving or a new snapshot drops the bubble", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(chat("a", YOU, "space", "một"), 100);
    m.apply({ type: "chat:removed", chatMessageId: "a", channel: "space", t: 2 } as ServerMessage, 200);
    expect(m.bubbles.has(YOU)).toBe(false);
    m.apply(chat("b", YOU, "space", "hai"), 300);
    m.apply({ type: "avatar:left", shortId: 2, t: 3 } as ServerMessage, 400);
    expect(m.bubbles.has(YOU)).toBe(false);
    m.apply(chat("c", ME, "zone", "ba"), 500);
    m.apply(snapshot(), 600);
    expect(m.bubbles.size).toBe(0);
  });
});

test("NPCs stay on the map without becoming media participants and reset on a new snapshot", () => {
  const model = new WorldModel();
  model.apply(snapshot(), 0);
  model.apply({ type: "npc:state", userId: YOU, status: "idle" }, 1);
  const media = mediaWorldSource(model);
  expect(model.byUser(YOU)?.displayName).toBeDefined();
  expect(media.displayOf(YOU)).toBeNull();
  expect(media.positionOf(YOU)).toBeNull();
  expect(media.displayOf(ME)).toBeDefined();
  model.apply(snapshot(), 2);
  expect(model.npcs.size).toBe(0);
  expect(media.displayOf(YOU)?.displayName).toBeDefined();
});

test("placed purchases reach the WorldView from realtime and reconnect state", () => {
  const model = new WorldModel();
  const view = worldViewSource(model);
  const initial = snapshot();
  if (initial.type !== "space:snapshot") throw new Error("Expected a space snapshot.");
  const radio = {
    spaceItemId: "0198a000-0000-7000-8000-0000000000aa",
    itemKey: "radio",
    function: "radio" as const,
    tx: 4,
    ty: 6,
    dir: "down" as const,
    zoneId: null,
    stored: false,
    level: 1,
    builtin: false,
    placedBy: ME,
    state: null,
  };
  model.apply(initial, 1);
  model.apply({ type: "item:placed", spaceItem: radio, t: 2 }, 2);
  model.apply({ type: "item:placed", spaceItem: radio, t: 2 }, 2);
  expect(view.spaceItems()).toEqual([
    { id: radio.spaceItemId, itemKey: "radio", tx: 4, ty: 6, active: false, editable: false },
  ]);
  model.apply({ ...initial, spaceItems: [radio] }, 3);
  expect(view.spaceItems()).toHaveLength(1);
  model.apply(initial, 4);
  expect(view.spaceItems()).toHaveLength(0);
});
