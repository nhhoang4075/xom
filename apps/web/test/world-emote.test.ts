import { describe, expect, test } from "bun:test";
import { EMOTE_KEYS } from "@xom/core/rules/emote";
import { type Look, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { EMOTE_OPTIONS, emoteImageUrl } from "#src/lib/world/emote-art.ts";
import { EMOTE_MIN_INTERVAL_MS, emoteSendAllowed } from "#src/lib/world/emote-rate.ts";
import { emoteKeyForCode } from "#src/lib/world/emote-shortcut.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";
const YOU = "0198a000-0000-7000-8000-0000000000b2";
const LOOK: Look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const avatar = (userId: string, shortId: number) => ({
  userId,
  shortId,
  handle: `u${shortId}`,
  displayName: `Người ${shortId}`,
  look: LOOK,
  x: 100 * shortId,
  y: 100,
  elevation: 0,
  dir: "down" as const,
  moving: false,
  presence: { state: "online" as const, activity: null },
  zoneId: null,
});

const snapshot = (): ServerMessage =>
  ({
    type: "space:snapshot",
    spaceId: "s",
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: ME, shortId: 1, role: "owner", resumed: false, focusSession: null },
    spaceLevel: 1,
    avatars: [avatar(ME, 1), avatar(YOU, 2)],
    zones: [],
    areas: [],
    spaceItems: [],
    activeMeetups: [],
  }) as ServerMessage;

const shown = (userId: string, emoteKey: string) =>
  ({ type: "emote:shown", userId, emoteKey, t: 1 }) as unknown as ServerMessage;

const emoteOf = (m: WorldModel, userId: string) =>
  [...worldViewSource(m).avatars(0)].find((a) => a.userId === userId)?.emote;

describe("emote:shown in the client model", () => {
  test("the sender gets the emote stamped with the local arrival time", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(shown(YOU, "wave"), 1234);
    expect(emoteOf(m, YOU)).toEqual({ key: "wave", at: 1234 });
  });
  test("a new emote from the same person replaces the old one", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(shown(YOU, "wave"), 100);
    m.apply(shown(YOU, "party"), 900);
    expect(emoteOf(m, YOU)).toEqual({ key: "party", at: 900 });
  });
  test("an unknown emote key is ignored", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(shown(YOU, "not_a_key"), 100);
    expect(emoteOf(m, YOU)).toBeNull();
  });
  test("a snapshot clears the emotes", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(shown(YOU, "heart"), 100);
    m.apply(snapshot(), 200);
    expect(emoteOf(m, YOU)).toBeNull();
  });
});

describe("emote client helpers", () => {
  test("keys 1 to 6 map to the emote keys in order and other codes are ignored", () => {
    expect(["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6"].map(emoteKeyForCode)).toEqual([
      "wave",
      "heart",
      "laugh",
      "thumbs_up",
      "thumbs_down",
      "party",
    ]);
    expect(emoteKeyForCode("Digit7")).toBeUndefined();
    expect(emoteKeyForCode("Numpad1")).toBeUndefined();
    expect(emoteKeyForCode("KeyA")).toBeUndefined();
  });
  test("at most one emote per second", () => {
    expect(EMOTE_MIN_INTERVAL_MS).toBe(1000);
    expect(emoteSendAllowed(null, 0)).toBe(true);
    expect(emoteSendAllowed(5000, 5999)).toBe(false);
    expect(emoteSendAllowed(5000, 6000)).toBe(true);
  });
});

describe("emote pictures", () => {
  test("each picker emote has a Fluent image under public/emotes", async () => {
    expect(EMOTE_OPTIONS.map((option) => option.key)).toEqual([...EMOTE_KEYS]);
    for (const option of EMOTE_OPTIONS) {
      expect(emoteImageUrl(option.key)).toBe(`/emotes/${option.key}.png`);
      expect(await Bun.file(`${import.meta.dir}/../public${emoteImageUrl(option.key)}`).exists()).toBe(true);
    }
  });
});

test("a received thanks event shows hearts on both avatars", () => {
  const m = new WorldModel();
  m.apply(snapshot(), 0);
  m.apply(
    { type: "thanks:given", thanksId: Bun.randomUUIDv7(), fromUserId: ME, toUserId: YOU, fileId: null, t: 1 },
    123,
  );
  expect(emoteOf(m, ME)).toEqual({ key: "heart", at: 123 });
  expect(emoteOf(m, YOU)).toEqual({ key: "heart", at: 123 });
});
