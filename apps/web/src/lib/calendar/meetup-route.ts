import { Id } from "@xom/protocol";

export const MEETUP_LINK_PARAM = "meetupId";

export function meetupHref(spaceId: string, meetupId: string): string {
  return `/s/${encodeURIComponent(spaceId)}?${MEETUP_LINK_PARAM}=${encodeURIComponent(meetupId)}`;
}

export function clearMeetupHref(href: string): string {
  const url = new URL(href, "http://xom.invalid");
  url.searchParams.delete(MEETUP_LINK_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function sharedMeetupHref(candidate: string, origin: string): string | null {
  try {
    const url = new URL(candidate, origin);
    if (url.origin !== origin || url.username || url.password || url.hash) return null;
    const space = /^\/s\/([^/]+)$/.exec(url.pathname)?.[1];
    const meetupId = url.searchParams.get(MEETUP_LINK_PARAM);
    if (!space || !meetupId || !Id.safeParse(space).success || !Id.safeParse(meetupId).success) return null;
    if ([...url.searchParams].length !== 1) return null;
    return meetupHref(space, meetupId);
  } catch {
    return null;
  }
}
