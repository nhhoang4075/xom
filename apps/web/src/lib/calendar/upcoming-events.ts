import type { Meetup } from "@xom/protocol";

export function upcomingEvents<T extends Pick<Meetup, "startsAt" | "cancelledAt">>(
  spaces: readonly { spaceName: string; items: T[] }[],
  now: number,
) {
  return spaces
    .flatMap(({ spaceName, items }) =>
      items
        .filter((meetup) => meetup.cancelledAt === null && Date.parse(meetup.startsAt) >= now)
        .map((meetup) => ({ meetup, spaceName })),
    )
    .sort((a, b) => Date.parse(a.meetup.startsAt) - Date.parse(b.meetup.startsAt));
}
