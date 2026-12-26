import {
  can,
  canScheduleReminder,
  getsMeetupReminder,
  isReminderDue,
  MEETUP,
  type Role,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { Notification } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { MeetupBrief } from "@xom/protocol/realtime";
import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";
import type { z } from "zod";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { meetups, meetupRsvps, zones } = schema;
type MeetupRow = typeof meetups.$inferSelect;
type ReminderDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

export type MeetupOccurrence = { meetupId: string; startsAt: number };

export async function loadMeetupOccurrence(
  deps: Pick<Deps, "db">,
  meetupId: string,
): Promise<(MeetupOccurrence & { cancelled: boolean }) | null> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  return row ? { meetupId, startsAt: row.startsAt.getTime(), cancelled: row.cancelledAt !== null } : null;
}

export async function occurrencesToRemind(
  deps: Pick<Deps, "db" | "clock">,
  lookaheadMs: number,
): Promise<MeetupOccurrence[]> {
  const now = deps.clock.now().getTime();
  const from = new Date(now + MEETUP.reminderBeforeMs - MEETUP.reminderToleranceMs);
  const to = new Date(now + MEETUP.reminderBeforeMs + lookaheadMs);
  const rows = await deps.db
    .select({ meetupId: meetups.id, startsAt: meetups.startsAt })
    .from(meetups)
    .where(and(isNull(meetups.cancelledAt), gte(meetups.startsAt, from), lte(meetups.startsAt, to)))
    .orderBy(asc(meetups.startsAt));
  return rows
    .map((row) => ({ meetupId: row.meetupId, startsAt: row.startsAt.getTime() }))
    .filter((occurrence) => canScheduleReminder(occurrence.startsAt, now));
}

export async function loadStartingMeetup(
  deps: Pick<Deps, "db" | "clock">,
  spaceId: string,
  meetupId: string,
): Promise<z.output<typeof MeetupBrief> | null> {
  const [row] = await deps.db
    .select()
    .from(meetups)
    .where(and(eq(meetups.id, meetupId), eq(meetups.spaceId, spaceId), isNull(meetups.cancelledAt)))
    .limit(1);
  if (!row || !isReminderDue(row.startsAt.getTime(), deps.clock.now().getTime())) return null;
  return {
    meetupId: row.id,
    title: row.title,
    zoneId: row.zoneId,
    hostId: row.hostId,
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
  };
}

function canSeeMeetup(row: MeetupRow, userId: string, role: Role, invited: boolean): boolean {
  return (
    row.visibility !== "invited" ||
    can(role, "meetup.view", {
      isAuthor: row.hostId === userId,
      isLiveMeetupInvitee: invited,
      zonePrivacy: "private",
    })
  );
}

async function reminderRecipients(deps: Pick<Deps, "db">, row: MeetupRow) {
  const rsvps = await deps.db.select().from(meetupRsvps).where(eq(meetupRsvps.meetupId, row.id));
  const candidates = rsvps.filter(getsMeetupReminder);
  const members = await currentMembers(
    deps,
    row.spaceId,
    candidates.map((rsvp) => rsvp.userId),
  );
  const recipients: { userId: string; answer: "yes" | "maybe" | "no" | null; inApp: boolean }[] = [];
  for (const { userId, answer, invited } of candidates) {
    const role = members.get(userId);
    if (!role || !canSeeMeetup(row, userId, role, invited)) continue;
    try {
      const [userSettings, memberSettings] = await Promise.all([
        getUserSettings(deps, userId),
        getMemberSettings(deps, row.spaceId, userId),
      ]);
      if (memberSettings.muteSpace && answer !== "yes") continue;
      const channels = userSettings.notifications.meetup_starting;
      if (channels.in_app || channels.push) recipients.push({ userId, answer, inApp: channels.in_app });
    } catch (error) {
      if (error instanceof AppError && error.code === "not_found") continue;
      throw error;
    }
  }
  return recipients;
}

export async function remindMeetup(deps: ReminderDeps, occurrence: MeetupOccurrence): Promise<void> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, occurrence.meetupId)).limit(1);
  const now = deps.clock.now().getTime();
  if (!row || row.cancelledAt !== null || row.startsAt.getTime() !== occurrence.startsAt) return;
  if (!isReminderDue(occurrence.startsAt, now)) return;

  const recipients = await reminderRecipients(deps, row);
  if (recipients.length === 0) return;
  const [zone] = row.zoneId
    ? await deps.db.select({ name: zones.name }).from(zones).where(eq(zones.id, row.zoneId)).limit(1)
    : [];
  const kind: Notification["kind"] = "meetup_starting";
  const occurrenceKey = `${kind}:${row.id}:${occurrence.startsAt}`;

  for (const { userId, answer, inApp } of recipients) {
    const dedupeKey = `${occurrenceKey}:${userId}`;
    const data = {
      meetupId: row.id,
      spaceId: row.spaceId,
      title: row.title,
      zoneId: row.zoneId,
      zoneName: zone?.name ?? null,
      startsAt: occurrence.startsAt,
      answer,
    };
    if (inApp) {
      await writeNotification(deps, { userId, kind, spaceId: row.spaceId, data, dedupeKey });
      continue;
    }
    await deps.eventBus.publish(
      {
        busEventId: deps.ids.uuid(),
        type: "notification.push_requested",
        v: BUS_EVENT_VERSION,
        t: now,
        spaceId: row.spaceId,
        data: { pushDeliveryId: dedupeKey, userId, kind, data },
      },
      { deduplicate: true, deduplicationKey: dedupeKey },
    );
  }

  const userIds = recipients.filter((recipient) => recipient.inApp).map((recipient) => recipient.userId);
  if (userIds.length === 0) return;
  await deps.eventBus.publish(
    {
      busEventId: deps.ids.uuid(),
      type: "meetup.reminded",
      v: BUS_EVENT_VERSION,
      t: now,
      spaceId: row.spaceId,
      data: { meetupId: row.id, userIds },
    },
    { deduplicate: true, deduplicationKey: occurrenceKey },
  );
}
