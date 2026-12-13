import { reminderAt } from "@xom/core/rules";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { meetups, meetupRsvps, zones } = schema;
type MeetupRow = typeof meetups.$inferSelect;

export type MeetupClockKind = "remind" | "start" | "end";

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
    { meetupId: meetup.meetupId, kind: "remind", at: reminderAt(meetup.startsAt) },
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
  const expected = job.kind === "remind" ? reminderAt(startsAt) : job.kind === "start" ? startsAt : endsAt;
  if (expected !== job.at) return false;
  if (job.kind === "remind") {
    await remindAttendees(deps, row);
    return true;
  }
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

export async function meetupReminderRecipients(deps: Pick<Deps, "db">, row: MeetupRow): Promise<string[]> {
  const rsvps = await deps.db
    .select({ userId: meetupRsvps.userId, answer: meetupRsvps.answer, invited: meetupRsvps.invited })
    .from(meetupRsvps)
    .where(eq(meetupRsvps.meetupId, row.id));
  const candidates = rsvps.filter(
    (r) => r.answer === "yes" || r.answer === "maybe" || (r.answer === null && r.invited),
  );
  if (candidates.length === 0) return [];
  const members = await currentMembers(
    { db: deps.db },
    row.spaceId,
    candidates.map((r) => r.userId),
  );
  const recipients: string[] = [];
  for (const r of candidates) {
    if (!members.has(r.userId)) continue;
    try {
      const [userSettings, memberSettings] = await Promise.all([
        getUserSettings({ db: deps.db }, r.userId),
        getMemberSettings({ db: deps.db }, row.spaceId, r.userId),
      ]);
      if (!userSettings.notifications.meetup_starting.in_app) continue;
      if (memberSettings.muteSpace && r.answer !== "yes") continue;
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") continue;
      throw error;
    }
    recipients.push(r.userId);
  }
  return recipients;
}

async function remindAttendees(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  row: MeetupRow,
): Promise<void> {
  const userIds = await meetupReminderRecipients(deps, row);
  if (userIds.length === 0) return;
  const [zone] = row.zoneId
    ? await deps.db.select({ name: zones.name }).from(zones).where(eq(zones.id, row.zoneId)).limit(1)
    : [];
  const startsAt = row.startsAt.getTime();
  for (const userId of userIds) {
    await writeNotification(deps, {
      userId,
      kind: "meetup_starting",
      spaceId: row.spaceId,
      data: {
        meetupId: row.id,
        title: row.title,
        zoneId: row.zoneId,
        zoneName: zone?.name ?? null,
        startsAt,
      },
      dedupeKey: `meetup_starting:${row.id}:${startsAt}:${userId}`,
    });
  }
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "meetup.reminded",
    v: 1,
    t: deps.clock.now().getTime(),
    spaceId: row.spaceId,
    data: { meetupId: row.id, userIds },
  });
}
