import type { CreateMeetupRequest, Meetup, UpdateMeetupRequest } from "@xom/protocol";
import { repeatOf } from "./week.ts";

export type MeetupEditScope = "occurrence" | "series";

export function meetupChanges(
  meetup: Meetup,
  body: CreateMeetupRequest,
  scope: MeetupEditScope,
): UpdateMeetupRequest | null {
  const changes: UpdateMeetupRequest = {
    ...(body.title !== meetup.title ? { title: body.title } : {}),
    ...(body.description !== meetup.description ? { description: body.description } : {}),
    ...(body.kind !== meetup.kind ? { kind: body.kind } : {}),
    ...(body.zoneId !== meetup.zoneId ? { zoneId: body.zoneId } : {}),
    ...(body.reserveZone !== meetup.reserveZone ? { reserveZone: body.reserveZone } : {}),
    ...(Date.parse(body.startsAt) !== Date.parse(meetup.startsAt) ? { startsAt: body.startsAt } : {}),
    ...(Date.parse(body.endsAt) !== Date.parse(meetup.endsAt) ? { endsAt: body.endsAt } : {}),
    ...(scope === "series" && repeatOf(body.rrule ?? null) !== repeatOf(meetup.rrule)
      ? { rrule: body.rrule }
      : {}),
  };
  return Object.keys(changes).length > 0 ? changes : null;
}
