import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { meetups } = schema;

export type MeetupClockKind = "start" | "end";

export interface MeetupClockJob {
  meetupId: string;
  kind: MeetupClockKind;
  at: number;
}

export function meetupClockJobs(meetup: {
  meetupId: string;
  startsAt: number;
  endsAt: number;
}): MeetupClockJob[] {
  return [
    { meetupId: meetup.meetupId, kind: "start", at: meetup.startsAt },
    { meetupId: meetup.meetupId, kind: "end", at: meetup.endsAt },
  ];
}

export async function runMeetupClock(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  job: MeetupClockJob,
): Promise<boolean> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, job.meetupId)).limit(1);
  if (!row || row.cancelledAt !== null) return false;
  const startsAt = row.startsAt.getTime();
  const endsAt = row.endsAt.getTime();
  if ((job.kind === "start" ? startsAt : endsAt) !== job.at) return false;
  const base = {
    busEventId: deps.ids.uuid(),
    v: 1 as const,
    t: deps.clock.now().getTime(),
    spaceId: row.spaceId,
  };
  if (job.kind === "start") {
    await deps.eventBus.publish({
      ...base,
      type: "meetup.started",
      data: { meetupId: row.id, zoneId: row.zoneId },
    });
  } else {
    await deps.eventBus.publish({
      ...base,
      type: "meetup.ended",
      data: { meetupId: row.id, hostId: row.hostId, zoneId: row.zoneId, startsAt, endsAt },
    });
  }
  return true;
}
