import { Id, type Meetup } from "@xom/protocol";

export interface MeetupDestination {
  meetupId: string;
  startsAt: number;
}

export function goToHref(spaceId: string, meetupId: string, startsAt: number): string {
  return `/s/${encodeURIComponent(spaceId)}?goToMeetup=${encodeURIComponent(meetupId)}&startsAt=${startsAt}`;
}

export function readGoToRoute(href: string): { destination: MeetupDestination | null; cleanHref: string } {
  const url = new URL(href, "http://xom.invalid");
  const meetupId = url.searchParams.get("goToMeetup");
  const startsAtParam = url.searchParams.get("startsAt");
  const startsAt = startsAtParam === null ? NaN : Number(startsAtParam);
  url.searchParams.delete("goToMeetup");
  url.searchParams.delete("startsAt");
  url.searchParams.delete("goTo");
  const destination =
    Id.safeParse(meetupId).success &&
    meetupId !== null &&
    Number.isSafeInteger(startsAt) &&
    startsAt > 0 &&
    startsAt < 8_640_000_000_000_000
      ? { meetupId, startsAt }
      : null;
  return { destination, cleanHref: `${url.pathname}${url.search}${url.hash}` };
}

export function currentMeetupZone(
  items: readonly Pick<Meetup, "spaceId" | "meetupId" | "startsAt" | "endsAt" | "zoneId" | "cancelledAt">[],
  spaceId: string,
  destination: MeetupDestination,
  now: number,
): string | null {
  const meetup = items.find(
    (item) =>
      item.spaceId === spaceId &&
      item.meetupId === destination.meetupId &&
      Date.parse(item.startsAt) === destination.startsAt &&
      item.cancelledAt === null &&
      Date.parse(item.endsAt) > now,
  );
  return meetup?.zoneId ?? null;
}
