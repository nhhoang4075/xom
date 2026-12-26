import type { Meetup } from "@xom/protocol";
import { meetupEnd, zonedInstant, zonedParts } from "./zoned-time.ts";

function clocks(meetup: Meetup): { from: string; to: string } {
  return {
    from: zonedParts(Date.parse(meetup.startsAt), meetup.timezone).time,
    to: zonedParts(Date.parse(meetup.endsAt), meetup.timezone).time,
  };
}

function valuesOf(meetup: Meetup): string {
  const { title, description, kind, zoneId, reserveZone } = meetup;
  return JSON.stringify([title, description, kind, zoneId, reserveZone, clocks(meetup)]);
}

export function seriesToEdit(first: Meetup, occurrences: readonly Meetup[], now: number): Meetup {
  if (Date.parse(first.startsAt) > now) return first;
  const pending = occurrences.filter(
    (meetup) =>
      meetup.meetupId === first.meetupId && meetup.cancelledAt === null && Date.parse(meetup.startsAt) > now,
  );
  const values = pending.map(valuesOf);
  const next =
    pending[values.findIndex((value, index) => values.indexOf(value, index + 1) !== -1)] ?? pending[0];
  if (!next || values.includes(valuesOf(first))) return first;

  const { from, to } = clocks(next);
  const startsAt = zonedInstant(first.occurrence, from, first.timezone);
  const endsAt = meetupEnd(first.occurrence, from, to, first.timezone);
  if (!startsAt || !endsAt) return first;
  return {
    ...next,
    occurrence: first.occurrence,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  };
}
