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
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { meetupOccurrences, seriesTouches } from "#src/calendar/meetup-occurrences.ts";
import { writeNotification } from "#src/notifications/write-notification.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { getMemberSettings } from "#src/spaces/spaces.ts";
import { getUserSettings } from "#src/users/settings.ts";
import { currentMembers } from "#src/world/members.ts";

const { meetups, meetupRsvps, zones } = schema;
type MeetupRow = typeof meetups.$inferSelect;
type ReminderDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

export type MeetupReminder = { meetupId: string; startsAt: number };

const remindableOccurrences = (row: MeetupRow) =>
  meetupOccurrences(row).filter((occurrence) => occurrence.cancelledAt === null);

const remindersOf = (row: MeetupRow): MeetupReminder[] =>
  remindableOccurrences(row).map(({ startsAt }) => ({ meetupId: row.id, startsAt }));

export async function loadMeetupReminders(
  deps: Pick<Deps, "db">,
  meetupId: string,
): Promise<{ reminders: MeetupReminder[]; cancelled: boolean } | null> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  return row ? { reminders: remindersOf(row), cancelled: row.cancelledAt !== null } : null;
}

export async function occurrencesToRemind(
  deps: Pick<Deps, "db" | "clock">,
  lookaheadMs: number,
): Promise<MeetupReminder[]> {
  const now = deps.clock.now().getTime();
  const to = now + MEETUP.reminderBeforeMs + lookaheadMs;
  const rows = await deps.db
    .select()
    .from(meetups)
    .where(and(isNull(meetups.cancelledAt), seriesTouches(new Date(now), new Date(to))));
  return rows
    .flatMap((row) => {
      const seriesTimeSetAt = (row.timeSetAt ?? row.createdAt).getTime();
      return remindableOccurrences(row)
        .filter(({ startsAt, timeSetAt }) => canScheduleReminder(startsAt, timeSetAt ?? seriesTimeSetAt))
        .map(({ startsAt }) => ({ meetupId: row.id, startsAt }));
    })
    .filter(({ startsAt }) => startsAt > now && startsAt <= to)
    .sort((a, b) => a.startsAt - b.startsAt);
}

export async function loadStartingMeetup(
  deps: Pick<Deps, "db" | "clock">,
  spaceId: string,
  meetupId: string,
  startsAt?: number,
): Promise<z.output<typeof MeetupBrief> | null> {
  const [row] = await deps.db
    .select()
    .from(meetups)
    .where(and(eq(meetups.id, meetupId), eq(meetups.spaceId, spaceId), isNull(meetups.cancelledAt)))
    .limit(1);
  if (!row) return null;
  const now = deps.clock.now().getTime();
  const occurrence = remindableOccurrences(row).find(
    (item) => (startsAt === undefined || item.startsAt === startsAt) && isReminderDue(item.startsAt, now),
  );
  if (!occurrence) return null;
  return {
    meetupId: row.id,
    title: occurrence.title,
    zoneId: occurrence.zoneId,
    hostId: row.hostId,
    startsAt: occurrence.startsAt,
    endsAt: occurrence.endsAt,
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

export async function remindMeetup(deps: ReminderDeps, reminder: MeetupReminder): Promise<void> {
  await deps.db.transaction(async (tx) => {
    const [row] = await tx.select().from(meetups).where(eq(meetups.id, reminder.meetupId)).for("share");
    await sendReminder(deps, row, reminder);
  });
}

async function sendReminder(
  deps: ReminderDeps,
  row: MeetupRow | undefined,
  reminder: MeetupReminder,
): Promise<void> {
  const now = deps.clock.now().getTime();
  if (!row || row.cancelledAt !== null) return;
  const occurrence = remindableOccurrences(row).find(({ startsAt }) => startsAt === reminder.startsAt);
  if (!occurrence || !isReminderDue(occurrence.startsAt, now)) return;

  const recipients = await reminderRecipients(deps, row);
  if (recipients.length === 0) return;
  const [zone] = occurrence.zoneId
    ? await deps.db.select({ name: zones.name }).from(zones).where(eq(zones.id, occurrence.zoneId)).limit(1)
    : [];
  const kind: Notification["kind"] = "meetup_starting";
  const occurrenceKey = `${kind}:${row.id}:${occurrence.startsAt}`;

  for (const { userId, answer, inApp } of recipients) {
    const dedupeKey = `${occurrenceKey}:${userId}`;
    const data = {
      meetupId: row.id,
      spaceId: row.spaceId,
      title: occurrence.title,
      zoneId: occurrence.zoneId,
      zoneName: zone?.name ?? null,
      startsAt: occurrence.startsAt,
      endsAt: occurrence.endsAt,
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
      data: { meetupId: row.id, startsAt: occurrence.startsAt, userIds },
    },
    { deduplicate: true, deduplicationKey: occurrenceKey },
  );
}
