import type { Meetup } from "@xom/protocol";

export function upcomingEvents<
  T extends Pick<Meetup, "startsAt" | "cancelledAt">,
  S extends { spaceName: string },
>(spaces: readonly (S & { items: T[] })[], now: number) {
  return spaces
    .flatMap(({ items, ...space }) =>
      items
        .filter((meetup) => meetup.cancelledAt === null && Date.parse(meetup.startsAt) >= now)
        .map((meetup) => ({ meetup, ...space })),
    )
    .sort((a, b) => Date.parse(a.meetup.startsAt) - Date.parse(b.meetup.startsAt));
}
