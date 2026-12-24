import { describe, expect, test } from "bun:test";
import type { ZoneReservation } from "@xom/core/sim";
import type { SpaceRuntimes } from "#src/space-registry.ts";
import { createZoneReservationSync, type MeetupChangedEvent } from "#src/zone-reservation-sync.ts";

const spaceId = "0198a000-0000-7000-8000-0000000000c3";
const meetupId = "0198a000-0000-7000-8000-0000000000d4";
const quiet = { info() {}, warn() {}, error() {} };

const event = (space: string | null = spaceId): MeetupChangedEvent => ({
  busEventId: Bun.randomUUIDv7(),
  type: "meetup.cancelled",
  v: 1,
  t: 100,
  spaceId: space,
  data: { meetupId },
});

const reservation = (title: string): ZoneReservation => ({
  meetup: { meetupId, title, zoneId: null, hostId: meetupId, startsAt: 0, endsAt: 200 },
  inviteOnly: false,
  allowedUserIds: new Set(),
});

function setup() {
  const applied: string[][] = [];
  const loads: ReturnType<typeof Promise.withResolvers<ZoneReservation[]>>[] = [];
  const runtime = {
    sim: {
      setReservations: (list: readonly ZoneReservation[]) => {
        applied.push(list.map((r) => r.meetup.title));
        return { out: [], facts: [] };
      },
    },
  };
  const handle = createZoneReservationSync({
    log: quiet,
    now: () => 100,
    runtimes: {
      existing: async (id: string) => (id === spaceId ? runtime : undefined),
      emit: () => {},
    } as unknown as Pick<SpaceRuntimes, "existing" | "emit">,
    load: () => {
      const next = Promise.withResolvers<ZoneReservation[]>();
      loads.push(next);
      return next.promise;
    },
  });
  return { applied, loads, handle };
}

describe("zone reservation sync", () => {
  test("a slow older load finishes before the newer one is read", async () => {
    const { applied, loads, handle } = setup();
    const first = handle(event());
    const second = handle(event());
    await Bun.sleep(1);
    expect(loads).toHaveLength(1);

    loads[0]?.resolve([reservation("old")]);
    await first;
    await Bun.sleep(1);
    expect(loads).toHaveLength(2);
    loads[1]?.resolve([reservation("new")]);
    await second;
    expect(applied).toEqual([["old"], ["new"]]);
  });

  test("a failed load rejects and the next one still runs", async () => {
    const { applied, loads, handle } = setup();
    const first = handle(event());
    const second = handle(event());
    await Bun.sleep(1);
    loads[0]?.reject(new Error("database down"));
    await expect(first).rejects.toThrow("database down");
    await Bun.sleep(1);
    loads[1]?.resolve([]);
    await second;
    expect(applied).toEqual([[]]);
  });

  test("a closed space and a missing spaceId load nothing", async () => {
    const { loads, handle } = setup();
    await handle(event("0198a000-0000-7000-8000-0000000000ff"));
    await handle(event(null));
    expect(loads).toHaveLength(0);
  });
});
