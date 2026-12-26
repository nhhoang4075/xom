import { expect, test } from "bun:test";
import { type SimResult, SpaceSim, TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import { createNpcAccess } from "#src/npc/access.ts";

const npc = "0198b000-0000-7000-8000-000000000030";
const host = "0198b000-0000-7000-8000-000000000031";
const T0 = 100_000;

for (const inviteOnly of [false, true]) {
  test(`an NPC stays out of a zone held by ${inviteOnly ? "a private" : "a members"} event until it ends`, () => {
    const zone = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "pantry");
    if (!zone) throw new Error("Missing pantry");
    const { zoneId } = zone;
    const sim = new SpaceSim({
      spaceId: crypto.randomUUID(),
      map: TEAM_OFFICE_MAP_DATA,
      newId: () => crypto.randomUUID(),
      random: () => 0.5,
    });
    sim.join(
      {
        userId: npc,
        handle: "npc_may",
        displayName: "Mây",
        look: { body: { itemKey: "body_01" }, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
        role: "member",
        npc: true,
      },
      T0,
    );
    const open = () => createNpcAccess(sim, () => T0, new Set(), sim.snapshot(npc, T0));
    const access = open();
    const deliver = (result: SimResult) => {
      for (const { message } of result.out) access.update(message);
    };
    expect(access.entry(zoneId)).toEqual({ allow: true });

    const meetup = {
      meetupId: crypto.randomUUID(),
      title: "Workshop Git",
      zoneId,
      hostId: host,
      startsAt: T0 + 1_000,
      endsAt: T0 + 2_000,
    };
    deliver(sim.setReservations([{ meetup, inviteOnly, allowedUserIds: new Set([host]) }], T0));
    expect(access.entry(zoneId)).toEqual({ allow: true });
    deliver(sim.tick(T0 + 1_000));
    expect(access.entry(zoneId)).toEqual({ allow: false, reason: "reserved" });
    expect(open().entry(zoneId)).toEqual({ allow: false, reason: "reserved" });
    deliver(sim.tick(T0 + 2_000));
    expect(access.entry(zoneId)).toEqual({ allow: true });
  });
}
