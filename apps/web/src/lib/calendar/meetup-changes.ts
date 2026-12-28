import type { CreateMeetupRequest, Meetup, UpdateMeetupRequest } from "@xom/protocol";
import { repeatOf } from "./week.ts";

export type MeetupEditScope = "occurrence" | "series";

export function meetupChanges(
  meetup: Meetup,
  body: CreateMeetupRequest,
  scope: MeetupEditScope,
): UpdateMeetupRequest | null {
  const startsAtChanged = Date.parse(body.startsAt) !== Date.parse(meetup.startsAt);
  const endsAtChanged = Date.parse(body.endsAt) !== Date.parse(meetup.endsAt);
  const timeChanged = scope === "series" && (startsAtChanged || endsAtChanged);
  const changes: UpdateMeetupRequest = {
    ...(body.title !== meetup.title ? { title: body.title } : {}),
    ...(body.description !== meetup.description ? { description: body.description } : {}),
    ...(body.kind !== meetup.kind ? { kind: body.kind } : {}),
    ...(body.zoneId !== meetup.zoneId ? { zoneId: body.zoneId } : {}),
    ...(body.reserveZone !== meetup.reserveZone ? { reserveZone: body.reserveZone } : {}),
    ...(startsAtChanged || timeChanged ? { startsAt: body.startsAt } : {}),
    ...(endsAtChanged || timeChanged ? { endsAt: body.endsAt } : {}),
    ...(scope === "series" && repeatOf(body.rrule ?? null) !== repeatOf(meetup.rrule)
      ? { rrule: body.rrule }
      : {}),
    ...(scope === "series" && body.createNotes !== undefined && body.createNotes !== meetup.createNotes
      ? { createNotes: body.createNotes }
      : {}),
  };
  return Object.keys(changes).length > 0 ? changes : null;
}
