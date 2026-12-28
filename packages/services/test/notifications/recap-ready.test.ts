import { describe, expect, test } from "bun:test";
import type { RecapSource } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  createMeetup,
  createPost,
  createSpace,
  getUserSettings,
  notifyRecapReady,
  recapSourceOfEvent,
  updateMemberSettings,
  updateUserSettings,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { focusSessions, gatheringMembers, gatherings, notifications, spaceMembers, zones, zoneVisits } =
  schema;
const { deps, clock, signUp } = useServices("recap_ready");

const MIN_MS = 60_000;

async function setup() {
  const start = clock.now().getTime();
  const at = (minutes: number) => new Date(start + minutes * MIN_MS);
  const owner = (await signUp("owner")).user.id;
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm báo tin",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const spaceZones = await deps.db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const zone = spaceZones.find(({ zoneKey }) => zoneKey === "meeting-a")!;
  const join = async (role: "member" | "guest" = "member") => {
    const userId = (await signUp(role)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  const gather = async (userIds: string[]): Promise<RecapSource> => {
    const id = deps.ids.uuid();
    await deps.db
      .insert(gatherings)
      .values({ id, spaceId, zoneId: zone.id, startedAt: at(-40), endedAt: at(-2), peakMembers: 3 });
    await deps.db
      .insert(gatheringMembers)
      .values(userIds.map((userId) => ({ gatheringId: id, userId, joinedAt: at(-40) })));
    return { kind: "gathering", id };
  };
  return { owner, spaceId, zone, at, join, gather };
}

const written = (userId: string) =>
  deps.db.select().from(notifications).where(eq(notifications.userId, userId));

describe("recap_ready (F-SOC-05)", () => {
  test("everyone who was present gets one notification, also on redelivery", async () => {
    const s = await setup();
    const [a, b, absent] = [await s.join(), await s.join(), await s.join()];
    const source = await s.gather([s.owner, a, b]);
    await notifyRecapReady(deps, source);
    await notifyRecapReady(deps, source);
    for (const userId of [s.owner, a, b])
      expect(await written(userId)).toMatchObject([
        {
          kind: "recap_ready",
          spaceId: s.spaceId,
          payload: {
            spaceId: s.spaceId,
            sourceKind: "gathering",
            sourceId: source.id,
            title: `Tụ họp ở ${s.zone.name}`,
          },
        },
      ]);
    expect(await written(absent)).toEqual([]);
  });

  test("nothing is sent once the recap is posted or after 7 days", async () => {
    const s = await setup();
    const [a, b] = [await s.join(), await s.join()];
    const posted = await s.gather([s.owner, a, b]);
    await createPost(deps, a, { text: "xong", photoKeys: [], recapSource: posted });
    await notifyRecapReady(deps, posted);
    const old = await s.gather([s.owner, a, b]);
    const later = { now: () => s.at(7 * 24 * 60) };
    await notifyRecapReady({ ...deps, clock: later }, old);
    expect(await written(s.owner)).toEqual([]);
  });

  test("guests, former members and people who muted the xóm get nothing", async () => {
    const s = await setup();
    const [guest, left, muted, off] = [await s.join("guest"), await s.join(), await s.join(), await s.join()];
    await updateMemberSettings(deps, s.spaceId, muted, { muteSpace: true });
    const { revision } = await getUserSettings(deps, off);
    await updateUserSettings(deps, off, {
      revision,
      notifications: { recap_ready: { in_app: false, push: false } },
    });
    const source = await s.gather([guest, left, muted, off]);
    await deps.db.delete(spaceMembers).where(eq(spaceMembers.userId, left));
    await notifyRecapReady(deps, source);
    for (const userId of [guest, left, muted, off]) expect(await written(userId)).toEqual([]);
  });

  test("with in-app off and push on only a push is asked for", async () => {
    const s = await setup();
    const { revision } = await getUserSettings(deps, s.owner);
    await updateUserSettings(deps, s.owner, {
      revision,
      notifications: { recap_ready: { in_app: false, push: true } },
    });
    const source = await s.gather([s.owner]);
    const published: BusEvent[] = [];
    const eventBus = { ...deps.eventBus, publish: async (event: BusEvent) => void published.push(event) };
    await notifyRecapReady({ ...deps, eventBus }, source);
    expect(await written(s.owner)).toEqual([]);
    expect(published).toMatchObject([
      {
        type: "notification.push_requested",
        data: { userId: s.owner, kind: "recap_ready", data: { sourceId: source.id } },
      },
    ]);
  });

  test("an invited event tells only the people who may see it", async () => {
    const s = await setup();
    const [invited, walkedIn] = [await s.join(), await s.join()];
    const meetup = await createMeetup(deps, s.owner, s.spaceId, {
      title: "Họp kín",
      description: "",
      kind: "meeting",
      visibility: "invited",
      zoneId: s.zone.id,
      reserveZone: true,
      startsAt: s.at(1).toISOString(),
      endsAt: s.at(31).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [invited],
    });
    for (const userId of [invited, walkedIn])
      await deps.db.insert(zoneVisits).values({
        spaceId: s.spaceId,
        zoneId: s.zone.id,
        userId,
        enteredAt: s.at(1),
        lastSeenAt: s.at(31),
        leftAt: s.at(31),
      });
    const later = { ...deps, clock: { now: () => s.at(31) } };
    const source = await recapSourceOfEvent(later, {
      busEventId: deps.ids.uuid(),
      type: "meetup.ended",
      v: 1,
      t: s.at(31).getTime(),
      spaceId: s.spaceId,
      data: {
        meetupId: meetup.meetupId,
        hostId: s.owner,
        zoneId: s.zone.id,
        startsAt: s.at(1).getTime(),
        endsAt: s.at(31).getTime(),
      },
    });
    await notifyRecapReady(later, source!);
    expect(await written(walkedIn)).toEqual([]);
    expect((await written(invited)).filter((row) => row.kind === "recap_ready")).toMatchObject([
      { payload: { sourceKind: "meetup", title: "Họp kín" } },
    ]);
  });

  test("a focus session of an hour tells its owner, a shorter one does not", async () => {
    const s = await setup();
    const session = async (minutes: number) => {
      const id = deps.ids.uuid();
      await deps.db.insert(focusSessions).values({
        id,
        userId: s.owner,
        spaceId: s.spaceId,
        startedAt: s.at(-minutes),
        endedAt: s.at(0),
        endReason: "stopped",
        focusedSeconds: minutes * 60,
      });
      return { kind: "focus_session" as const, id };
    };
    await notifyRecapReady(deps, await session(59));
    expect(await written(s.owner)).toEqual([]);
    await notifyRecapReady(deps, await session(60));
    expect(await written(s.owner)).toMatchObject([{ payload: { title: "Phiên tập trung" } }]);
  });
});
