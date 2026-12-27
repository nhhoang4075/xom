import { expect, test } from "bun:test";
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";
const YOU = "0198a000-0000-7000-8000-0000000000b2";

const avatar = (userId: string, shortId: number) => ({
  userId,
  shortId,
  handle: `u${shortId}`,
  displayName: `Người ${shortId}`,
  look: { body: { itemKey: "body_01" }, outfit: null, hair: null },
  x: 100 * shortId,
  y: 100,
  elevation: 0,
  dir: "down",
  moving: false,
  presence: { state: "online", activity: null },
  zoneId: null,
});

test("other people's characters dim while the connection is lost, your own does not", () => {
  const model = new WorldModel();
  model.apply(
    {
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
    } as unknown as ServerMessage,
    0,
  );
  let lost = false;
  const source = worldViewSource(model, undefined, () => lost);
  const dimmed = () => [...source.avatars(0)].map((a) => a.dimmed);
  expect(dimmed()).toEqual([false, false]);
  lost = true;
  expect(dimmed()).toEqual([false, true]);
});
