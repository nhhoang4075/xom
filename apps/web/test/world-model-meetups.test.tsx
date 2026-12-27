import { describe, expect, test } from "bun:test";
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { MapTextAlternative } from "#src/app/s/[spaceId]/_components/map-text-alternative.tsx";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const START = Date.parse("2026-12-26T07:00:00Z");
const END = Date.parse("2026-12-26T08:30:00Z");

const meetup = (meetupId: string, zoneId: string | null, title: string | null) => ({
  meetupId,
  title,
  zoneId,
  hostId: title === null ? null : "u1",
  startsAt: START,
  endsAt: END,
});

const zone = (zoneId: string, mapKey: string, name: string) => ({
  zoneId,
  mapKey,
  name,
  privacy: "open",
  mode: "talk",
  locked: false,
  lockedBy: null,
  zoneRhythm: null,
  activeMeetupId: null,
});

const snapshot = (activeMeetups: ReturnType<typeof meetup>[]) =>
  ({
    type: "space:snapshot",
    spaceId: "s",
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: "u1", shortId: 1, role: "owner", resumed: false, focusSession: null },
    spaceLevel: 1,
    avatars: [],
    zones: [zone("za", "meeting-a", "Phòng họp A"), zone("zb", "meeting-b", "Phòng họp B")],
    areas: [],
    spaceItems: [],
    activeMeetups,
  }) as ServerMessage;

const titles = (m: WorldModel) =>
  Object.fromEntries([...worldViewSource(m).zones()].map((z) => [z.mapKey, z.eventTitle]));

const times = (m: WorldModel) =>
  Object.fromEntries([...worldViewSource(m).zones()].map((z) => [z.mapKey, z.eventTime]));

describe("live events in the client model (F-CAL-05)", () => {
  test("the snapshot gives the view the event of each zone", () => {
    const m = new WorldModel();
    m.apply(snapshot([meetup("m1", "za", "Workshop Git"), meetup("m2", null, "Đi ăn")]), 0);
    expect(titles(m)).toEqual({ "meeting-a": "Workshop Git", "meeting-b": null });
    expect([...worldViewSource(m).zones()].map(({ zoneId }) => zoneId)).toEqual(["za", "zb"]);
  });

  test("meetup:started shows, renames and moves the event; meetup:ended removes it", () => {
    const m = new WorldModel();
    m.apply(snapshot([]), 0);
    const start = (zoneId: string, title: string) =>
      m.apply({ type: "meetup:started", meetup: meetup("m1", zoneId, title), t: 1 } as ServerMessage, 0);
    expect(start("za", "Workshop")).toBe("state");
    expect(titles(m)["meeting-a"]).toBe("Workshop");
    start("za", "Workshop Git");
    expect(titles(m)["meeting-a"]).toBe("Workshop Git");
    start("zb", "Workshop Git");
    expect(titles(m)).toEqual({ "meeting-a": null, "meeting-b": "Workshop Git" });
    expect(m.apply({ type: "meetup:ended", meetupId: "m1", zoneId: "zb", t: 2 } as ServerMessage, 0)).toBe(
      "state",
    );
    expect(titles(m)).toEqual({ "meeting-a": null, "meeting-b": null });
  });

  test("an event the player may not view shows as a private event and its time until the server names it", () => {
    const m = new WorldModel();
    m.apply(snapshot([meetup("m1", "za", null)]), 0);
    expect(titles(m)).toEqual({ "meeting-a": "Sự kiện riêng", "meeting-b": null });
    expect(times(m)).toEqual({ "meeting-a": "14:00–15:30", "meeting-b": null });
    expect(renderToStaticMarkup(<MapTextAlternative model={m} />)).toContain(
      "(đang có lịch: Sự kiện riêng · 14:00–15:30)",
    );
    const started = (title: string | null) =>
      m.apply({ type: "meetup:started", meetup: meetup("m1", "za", title), t: 1 } as ServerMessage, 0);
    started("Workshop Git");
    expect(titles(m)["meeting-a"]).toBe("Workshop Git");
    expect(times(m)["meeting-a"]).toBeNull();
    started(null);
    expect(titles(m)["meeting-a"]).toBe("Sự kiện riêng");
    expect(times(m)["meeting-a"]).toBe("14:00–15:30");
  });

  test("the time of a private event follows the time zone of the xóm", () => {
    const m = new WorldModel();
    m.timeZone = "Asia/Tokyo";
    m.apply(snapshot([meetup("m1", "za", null)]), 0);
    expect(times(m)["meeting-a"]).toBe("16:00–17:30");
  });

  test("a new snapshot replaces the events of the old one", () => {
    const m = new WorldModel();
    m.apply(snapshot([meetup("m1", "za", "Workshop Git")]), 0);
    m.apply(snapshot([]), 1);
    expect(titles(m)).toEqual({ "meeting-a": null, "meeting-b": null });
  });

  test("the text version of the map names the event", () => {
    const m = new WorldModel();
    m.apply(snapshot([meetup("m1", "za", "Workshop Git")]), 0);
    expect(renderToStaticMarkup(<MapTextAlternative model={m} />)).toContain("(đang có lịch: Workshop Git)");
  });
});
