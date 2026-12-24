import { expect, test } from "bun:test";
import { currentMeetupZone, goToHref, readGoToRoute } from "#src/lib/go-to-route.ts";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const meetupId = "0194ef12-9a6b-7b39-ae29-31e62581c26e";
const zoneId = "0194ef12-9a6b-7b39-ae29-31e62581c26f";
const startsAt = Date.parse("2026-12-25T02:00:00.000Z");
const occurrence = { meetupId, startsAt };

test("a go-to link carries the occurrence and is cleaned once read", () => {
  expect(readGoToRoute(goToHref(spaceId, meetupId, startsAt))).toEqual({
    destination: occurrence,
    cleanHref: `/s/${spaceId}`,
  });
  expect(
    readGoToRoute(`https://xom.test/s/${spaceId}?board=1&goToMeetup=${meetupId}&occurrence=${startsAt}#map`),
  ).toEqual({
    destination: occurrence,
    cleanHref: `/s/${spaceId}?board=1#map`,
  });
});

test("legacy room-only reminders cannot walk without current event identity", () => {
  expect(readGoToRoute(`/s/${spaceId}?goTo=${zoneId}`)).toEqual({
    destination: null,
    cleanHref: `/s/${spaceId}`,
  });
  expect(readGoToRoute(`/s/${spaceId}?goToMeetup=${meetupId}&occurrence=invalid`).destination).toBeNull();
});

test("walk uses the current authorized occurrence room and never a stale room", () => {
  const item = {
    spaceId,
    meetupId,
    zoneId,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(startsAt + 3600000).toISOString(),
    cancelledAt: null,
  };
  expect(currentMeetupZone([item], spaceId, occurrence, startsAt - 600000)).toBe(zoneId);
  expect(
    currentMeetupZone([{ ...item, cancelledAt: item.startsAt }], spaceId, occurrence, startsAt),
  ).toBeNull();
  expect(currentMeetupZone([{ ...item, startsAt: item.endsAt }], spaceId, occurrence, startsAt)).toBeNull();
  expect(currentMeetupZone([item], spaceId, occurrence, startsAt + 3600000)).toBeNull();
  expect(currentMeetupZone([], spaceId, occurrence, startsAt)).toBeNull();
  expect(currentMeetupZone([{ ...item, spaceId: zoneId }], spaceId, occurrence, startsAt)).toBeNull();
});
