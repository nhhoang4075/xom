import { Id, IsoDate, type Meetup } from "@xom/protocol";

export const MEETUP_LINK_PARAM = "meetupId";
export const MEETUP_OCCURRENCE_PARAM = "occurrence";

export function linkedOccurrenceOf(meetup: Pick<Meetup, "rrule" | "occurrence">): string | undefined {
  return meetup.rrule === null ? undefined : meetup.occurrence;
}

export function meetupHref(spaceId: string, meetupId: string, occurrence?: string): string {
  const link = `/s/${encodeURIComponent(spaceId)}?${MEETUP_LINK_PARAM}=${encodeURIComponent(meetupId)}`;
  return occurrence === undefined
    ? link
    : `${link}&${MEETUP_OCCURRENCE_PARAM}=${encodeURIComponent(occurrence)}`;
}

export function meetupPageHref(
  meetup: Pick<Meetup, "spaceId" | "meetupId" | "rrule" | "occurrence">,
): string {
  const path = `/s/${encodeURIComponent(meetup.spaceId)}/meetups/${encodeURIComponent(meetup.meetupId)}`;
  const occurrence = linkedOccurrenceOf(meetup);
  return occurrence === undefined
    ? path
    : `${path}?${MEETUP_OCCURRENCE_PARAM}=${encodeURIComponent(occurrence)}`;
}

export function clearMeetupHref(href: string): string {
  const url = new URL(href, "http://xom.invalid");
  url.searchParams.delete(MEETUP_LINK_PARAM);
  url.searchParams.delete(MEETUP_OCCURRENCE_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function sharedMeetupHref(candidate: string, origin: string): string | null {
  try {
    const url = new URL(candidate, origin);
    if (url.origin !== origin || url.username || url.password || url.hash) return null;
    const space = /^\/s\/([^/]+)$/.exec(url.pathname)?.[1];
    const meetupId = url.searchParams.get(MEETUP_LINK_PARAM);
    if (!space || !meetupId || !Id.safeParse(space).success || !Id.safeParse(meetupId).success) return null;
    const occurrence = url.searchParams.get(MEETUP_OCCURRENCE_PARAM) ?? undefined;
    if (occurrence !== undefined && !IsoDate.safeParse(occurrence).success) return null;
    if ([...url.searchParams].length !== (occurrence === undefined ? 1 : 2)) return null;
    return meetupHref(space, meetupId, occurrence);
  } catch {
    return null;
  }
}
