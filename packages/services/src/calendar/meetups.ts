import {
  can,
  type EffectiveOccurrence,
  hasOverlap,
  meetupOccurrenceId,
  validDuration,
  validRepeat,
} from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type {
  CreateMeetupRequest,
  Meetup,
  MeetupRsvp,
  RsvpRequest,
  UpdateMeetupRequest,
} from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, asc, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { z } from "zod";
import { minutesNoteIds } from "#src/calendar/meetup-minutes.ts";
import {
  keepStartedOccurrences,
  meetupOccurrences,
  rootOccurrences,
  seriesBounds,
  seriesTouches,
} from "#src/calendar/meetup-occurrences.ts";
import { ensureZoneForMeetup, reserveZones } from "#src/calendar/zone-reservations.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { creatorTimezone, effectiveSpaceTimezone } from "#src/spaces/space-timezone.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { meetups, meetupRsvps, spaceBans, spaceMembers, users } = schema;
type MeetupRow = typeof meetups.$inferSelect;
type OccurrenceView = MeetupRow & { occurrence: string };

async function requireMeetupMember(deps: Pick<Deps, "db">, spaceId: string, actorId: string) {
  const membership = await requireMember(deps, spaceId, actorId);
  const [ban] = await deps.db
    .select({ userId: spaceBans.userId })
    .from(spaceBans)
    .where(and(eq(spaceBans.spaceId, spaceId), eq(spaceBans.userId, actorId)))
    .limit(1);
  if (ban) {
    if (membership.space.visibility === "private") throw notFound("Không tìm thấy xóm.");
    throw forbidden("Bạn đã bị cấm khỏi xóm này.");
  }
  return membership;
}

function ensureValidRepeat(startsAt: Date, rrule: string, timeZone: string): void {
  if (!validRepeat({ startsAt: startsAt.getTime(), rrule, timeZone })) {
    throw new AppError(
      "validation_failed",
      "Quy tắc lặp không hợp lệ: chỉ lặp hằng ngày, hằng tuần theo thứ (có thứ của ngày bắt đầu) hoặc hằng tháng, tối đa 52 lần.",
    );
  }
}

export function ensureOccurrencesApart(occurrences: readonly EffectiveOccurrence[]): void {
  if (hasOverlap(occurrences.filter((occurrence) => occurrence.cancelledAt === null))) {
    throw conflict("Các lần lặp của sự kiện bị trùng giờ với nhau.");
  }
}

async function meetupTimezone(
  deps: Pick<Deps, "db" | "clock">,
  space: typeof schema.spaces.$inferSelect,
  hostId: string,
): Promise<string> {
  return effectiveSpaceTimezone(space, deps.clock.now().getTime()) ?? (await creatorTimezone(deps, hostId));
}

function rejectDeferredMeetupFeatures(input: { autoRhythm?: "25_5" | "50_10" | null }): void {
  // TODO(spec/11 S13): implement automatic rhythm when its feature is available.
  if (input.autoRhythm != null) {
    throw new AppError("validation_failed", "Nhịp chung tự động chưa được hỗ trợ.");
  }
}

async function ensureInviteesAreMembers(
  db: DbOrTx,
  spaceId: string,
  inviteeIds: string[],
): Promise<string[]> {
  const unique = [...new Set(inviteeIds)];
  if (unique.length === 0) return unique;
  const rows = await db
    .select({ userId: spaceMembers.userId })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.userId, unique)));
  if (rows.length !== unique.length) {
    throw new AppError("validation_failed", "Người được mời phải là thành viên của xóm.");
  }
  return unique;
}

async function hydrateMeetups(
  deps: Pick<Deps, "db" | "clock">,
  rows: OccurrenceView[],
  actorId: string,
): Promise<Meetup[]> {
  if (!rows.length) return [];

  const hostIds = [...new Set(rows.map((r) => r.hostId))];
  const meetupIds = rows.map((r) => r.id);

  const [hostRows, rsvpRows, minutes] = await Promise.all([
    deps.db.select().from(users).where(inArray(users.id, hostIds)),
    deps.db.select().from(meetupRsvps).where(inArray(meetupRsvps.meetupId, meetupIds)),
    minutesNoteIds(deps, rows),
  ]);

  const hosts = new Map(hostRows.map((u) => [u.id, toUserSummary(u)]));
  const counts = new Map<string, { yes: number; maybe: number; no: number }>();
  const myRsvps = new Map<string, "yes" | "maybe" | "no" | null>();

  for (const id of meetupIds) counts.set(id, { yes: 0, maybe: 0, no: 0 });
  for (const r of rsvpRows) {
    if (r.answer) {
      const c = counts.get(r.meetupId);
      if (c) c[r.answer] += 1;
    }
    if (r.userId === actorId) myRsvps.set(r.meetupId, r.answer ?? null);
  }

  return rows.map((row) => {
    const host = hosts.get(row.hostId);
    if (!host) throw notFound("Không tìm thấy người tổ chức.");
    const occurrenceId = meetupOccurrenceId(row.id, row.occurrence);
    return {
      meetupId: row.id,
      spaceId: row.spaceId,
      title: row.title,
      description: row.description ?? "",
      kind: row.kind,
      visibility: row.visibility,
      host,
      zoneId: row.zoneId,
      reserveZone: row.reserveZone,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      rrule: row.rrule,
      occurrence: row.occurrence,
      timezone: row.timezone,
      autoRhythm: null,
      createNotes: row.createNotes,
      notesCollabDocId: minutes.has(occurrenceId) ? occurrenceId : null,
      rsvpCounts: counts.get(row.id) ?? { yes: 0, maybe: 0, no: 0 },
      myRsvp: myRsvps.get(row.id) ?? null,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

function rootView(row: MeetupRow): OccurrenceView {
  const [root] = rootOccurrences({ ...row, rrule: null });
  if (!root) throw notFound("Không tìm thấy sự kiện.");
  const kept = row.exceptions.some((exception) => exception.occurrence === root.occurrence && exception.kept);
  return kept
    ? occurrenceView(row, findOccurrence(row, root.occurrence))
    : { ...row, occurrence: root.occurrence };
}

export function occurrenceView(row: MeetupRow, occurrence: EffectiveOccurrence): OccurrenceView {
  const seriesCancelled = row.cancelledAt !== null && occurrence.endsAt > row.cancelledAt.getTime();
  const { timeSetAt: _, ...effective } = occurrence;
  return {
    ...row,
    ...effective,
    startsAt: new Date(occurrence.startsAt),
    endsAt: new Date(occurrence.endsAt),
    cancelledAt:
      occurrence.cancelledAt !== null
        ? new Date(occurrence.cancelledAt)
        : seriesCancelled
          ? row.cancelledAt
          : null,
  };
}

export async function hydrateOne(
  deps: Pick<Deps, "db" | "clock">,
  row: OccurrenceView,
  actorId: string,
): Promise<Meetup> {
  const [meetup] = await hydrateMeetups(deps, [row], actorId);
  if (!meetup) throw notFound("Không tìm thấy sự kiện.");
  return meetup;
}

export async function getVisibleMeetupRow(
  deps: Pick<Deps, "db">,
  actorId: string,
  meetupId: string,
): Promise<{
  row: MeetupRow;
  role: "owner" | "admin" | "member" | "guest";
  space: typeof schema.spaces.$inferSelect;
}> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  if (!row) throw notFound("Không tìm thấy sự kiện.");

  const { role, space } = await requireMeetupMember(deps, row.spaceId, actorId);
  if (row.visibility === "invited" && row.hostId !== actorId && role !== "owner" && role !== "admin") {
    const [invite] = await deps.db
      .select({ invited: meetupRsvps.invited })
      .from(meetupRsvps)
      .where(and(eq(meetupRsvps.meetupId, meetupId), eq(meetupRsvps.userId, actorId)))
      .limit(1);
    if (
      !can(role, "meetup.view", {
        isAuthor: false,
        isLiveMeetupInvitee: invite?.invited === true,
        zonePrivacy: "private",
      })
    ) {
      throw notFound("Không tìm thấy sự kiện.");
    }
  }
  return { row, role, space };
}

export function occurrenceViews(row: MeetupRow): OccurrenceView[] {
  if (row.rrule === null) return [rootView(row)];
  return meetupOccurrences(row).map((occurrence) => occurrenceView(row, occurrence));
}

export async function listMeetups(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  spaceId: string,
  query: { from: string; to: string },
): Promise<{ items: Meetup[] }> {
  const { role } = await requireMeetupMember(deps, spaceId, actorId);
  const fromDate = new Date(query.from);
  const toDate = new Date(query.to);

  const rows = await deps.db
    .select()
    .from(meetups)
    .where(and(eq(meetups.spaceId, spaceId), seriesTouches(fromDate, toDate)))
    .orderBy(asc(meetups.startsAt));

  if (!rows.length) return { items: [] };

  let invitedIds = new Set<string>();
  const invitedRows = rows.filter((r) => r.visibility === "invited");
  if (invitedRows.length > 0 && role !== "owner" && role !== "admin") {
    const rsvps = await deps.db
      .select({ meetupId: meetupRsvps.meetupId, invited: meetupRsvps.invited })
      .from(meetupRsvps)
      .where(
        and(
          inArray(
            meetupRsvps.meetupId,
            invitedRows.map((r) => r.id),
          ),
          eq(meetupRsvps.userId, actorId),
        ),
      );
    invitedIds = new Set(rsvps.filter((r) => r.invited).map((r) => r.meetupId));
  }

  const visible = rows.filter(
    (r) =>
      r.visibility === "members" ||
      r.hostId === actorId ||
      role === "owner" ||
      role === "admin" ||
      invitedIds.has(r.id),
  );

  const expanded = visible
    .flatMap((row) => occurrenceViews(row))
    .filter((row) => row.endsAt >= fromDate && row.startsAt <= toDate)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  return { items: await hydrateMeetups(deps, expanded, actorId) };
}

export async function createMeetup(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof CreateMeetupRequest>,
): Promise<Meetup> {
  const { role, space } = await requireMeetupMember(deps, spaceId, actorId);
  if (!can(role, "meetup.create")) throw forbidden("Bạn không có quyền tạo sự kiện.");

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (!validDuration(startsAt.getTime(), endsAt.getTime())) {
    throw new AppError("validation_failed", "Thời lượng sự kiện phải từ 5 phút đến 12 giờ.");
  }
  const timezone = await meetupTimezone(deps, space, actorId);
  if (input.rrule !== null) ensureValidRepeat(startsAt, input.rrule, timezone);
  rejectDeferredMeetupFeatures(input);
  await ensureZoneForMeetup(deps.db, spaceId, role, input);
  const invitees =
    input.visibility === "invited" ? await ensureInviteesAreMembers(deps.db, spaceId, input.inviteeIds) : [];

  const now = deps.clock.now();
  const { title, description, kind, zoneId, reserveZone, createNotes, rrule } = input;
  const series = {
    title,
    description,
    kind,
    zoneId,
    reserveZone,
    createNotes,
    startsAt,
    endsAt,
    rrule,
    timezone,
    exceptions: [],
  };
  const id = deps.ids.uuid();
  const inserted = await deps.db.transaction(async (tx) => {
    await reserveZones(tx, spaceId, meetupOccurrences(series));
    const [row] = await tx
      .insert(meetups)
      .values({
        ...series,
        ...seriesBounds(series),
        id,
        spaceId,
        hostId: actorId,
        visibility: input.visibility,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    if (invitees.length > 0) {
      await tx
        .insert(meetupRsvps)
        .values(
          invitees.map((userId) => ({
            meetupId: id,
            userId,
            invited: true,
            answer: null,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoNothing();
    }
    return row;
  });
  if (!inserted) throw new Error("Meetup insert returned no row");

  const meetup = await hydrateOne(deps, rootView(inserted), actorId);
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "meetup.created",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId,
    data: {
      meetupId: inserted.id,
      hostId: inserted.hostId,
      zoneId: inserted.zoneId,
      startsAt: inserted.startsAt.getTime(),
      endsAt: inserted.endsAt.getTime(),
    },
  });
  return meetup;
}

export function findOccurrence(row: MeetupRow, occurrence: string): EffectiveOccurrence {
  const found =
    row.rrule === null ? undefined : meetupOccurrences(row).find((o) => o.occurrence === occurrence);
  if (!found) throw notFound("Không tìm thấy lần lặp này của sự kiện.");
  return found;
}

export async function getMeetup(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  meetupId: string,
  occurrence?: string,
): Promise<Meetup> {
  const { row } = await getVisibleMeetupRow(deps, actorId, meetupId);
  const view =
    occurrence === undefined ? rootView(row) : occurrenceView(row, findOccurrence(row, occurrence));
  return hydrateOne(deps, view, actorId);
}

export async function updateMeetup(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  meetupId: string,
  input: z.output<typeof UpdateMeetupRequest>,
): Promise<Meetup> {
  const { row, role, space } = await getVisibleMeetupRow(deps, actorId, meetupId);
  if (!can(role, "meetup.update", { isAuthor: row.hostId === actorId })) {
    throw forbidden("Bạn không có quyền sửa sự kiện này.");
  }
  if (row.cancelledAt !== null) {
    throw conflict("Không thể sửa sự kiện đã bị huỷ.");
  }

  rejectDeferredMeetupFeatures(input);
  const newSeriesTimezone = input.rrule != null ? await meetupTimezone(deps, space, row.hostId) : null;

  const now = deps.clock.now();
  const updated = await deps.db.transaction(async (tx) => {
    const [locked] = await tx.select().from(meetups).where(eq(meetups.id, meetupId)).for("update");
    if (!locked) throw notFound("Không tìm thấy sự kiện.");
    if (locked.cancelledAt !== null) throw conflict("Không thể sửa sự kiện đã bị huỷ.");
    const rrule = input.rrule !== undefined ? input.rrule : locked.rrule;
    const root = {
      startsAt: input.startsAt !== undefined ? new Date(input.startsAt) : locked.startsAt,
      endsAt: input.endsAt !== undefined ? new Date(input.endsAt) : locked.endsAt,
      rrule,
      timezone: locked.rrule === null ? (newSeriesTimezone ?? locked.timezone) : locked.timezone,
    };
    if (!validDuration(root.startsAt.getTime(), root.endsAt.getTime())) {
      throw new AppError("validation_failed", "Thời lượng sự kiện phải từ 5 phút đến 12 giờ.");
    }
    if (rrule !== null) ensureValidRepeat(root.startsAt, rrule, root.timezone);
    const zoneId = input.zoneId !== undefined ? input.zoneId : locked.zoneId;
    const reserveZone = input.reserveZone ?? locked.reserveZone;
    await ensureZoneForMeetup(tx, locked.spaceId, role, { zoneId, reserveZone });
    const invitees =
      input.inviteeIds !== undefined && (input.visibility ?? locked.visibility) === "invited"
        ? await ensureInviteesAreMembers(tx, locked.spaceId, input.inviteeIds)
        : undefined;
    const dates = new Set(rootOccurrences(root).map((occurrence) => occurrence.occurrence));
    const edited = {
      title: input.title ?? locked.title,
      description: input.description ?? locked.description,
      kind: input.kind ?? locked.kind,
      zoneId,
      reserveZone,
      createNotes: input.createNotes ?? locked.createNotes,
      ...root,
      exceptions:
        rrule === null
          ? []
          : locked.exceptions.filter((exception) => dates.has(exception.occurrence) && !exception.skipped),
    };
    const series = keepStartedOccurrences(locked, edited, now.getTime());
    const occurrences = meetupOccurrences(series).filter(
      (occurrence) => series.rrule === null || occurrence.endsAt > now.getTime(),
    );
    ensureOccurrencesApart(occurrences);
    await reserveZones(tx, row.spaceId, occurrences, row.id);
    const rescheduled =
      series.startsAt.getTime() !== locked.startsAt.getTime() ||
      series.rrule !== locked.rrule ||
      series.timezone !== locked.timezone;
    const [next] = await tx
      .update(meetups)
      .set({
        ...series,
        ...(rescheduled ? { timeSetAt: now } : {}),
        ...seriesBounds(series),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        updatedAt: now,
      })
      .where(eq(meetups.id, meetupId))
      .returning();
    if (invitees !== undefined) {
      const dropped = [eq(meetupRsvps.meetupId, meetupId), eq(meetupRsvps.invited, true)];
      if (invitees.length > 0) dropped.push(notInArray(meetupRsvps.userId, invitees));
      await tx.delete(meetupRsvps).where(and(...dropped, isNull(meetupRsvps.answer)));
      await tx
        .update(meetupRsvps)
        .set({ invited: false, updatedAt: now })
        .where(and(...dropped));
      if (invitees.length > 0) {
        await tx
          .insert(meetupRsvps)
          .values(
            invitees.map((userId) => ({
              meetupId,
              userId,
              invited: true,
              answer: null,
              createdAt: now,
              updatedAt: now,
            })),
          )
          .onConflictDoUpdate({
            target: [meetupRsvps.meetupId, meetupRsvps.userId],
            set: { invited: true, updatedAt: now },
          });
      }
    }
    return next;
  });
  if (!updated) throw notFound("Không tìm thấy sự kiện.");

  const meetup = await hydrateOne(deps, rootView(updated), actorId);
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "meetup.updated",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId: updated.spaceId,
    data: {
      meetupId: updated.id,
      zoneId: updated.zoneId,
      startsAt: updated.startsAt.getTime(),
      endsAt: updated.endsAt.getTime(),
    },
  });
  return meetup;
}

export async function cancelMeetup(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  meetupId: string,
): Promise<void> {
  const { row, role } = await getVisibleMeetupRow(deps, actorId, meetupId);
  if (!can(role, "meetup.update", { isAuthor: row.hostId === actorId })) {
    throw forbidden("Bạn không có quyền huỷ sự kiện này.");
  }
  if (row.cancelledAt !== null) return;
  const now = deps.clock.now();
  await deps.db.update(meetups).set({ cancelledAt: now, updatedAt: now }).where(eq(meetups.id, meetupId));
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "meetup.cancelled",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId: row.spaceId,
    data: { meetupId: row.id },
  });
}

export async function setRsvp(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  meetupId: string,
  input: z.output<typeof RsvpRequest>,
): Promise<Meetup> {
  const { row } = await getVisibleMeetupRow(deps, actorId, meetupId);
  if (row.cancelledAt !== null) {
    throw conflict("Không thể trả lời sự kiện đã bị huỷ.");
  }

  const now = deps.clock.now();
  await deps.db
    .insert(meetupRsvps)
    .values({
      meetupId,
      userId: actorId,
      answer: input.answer,
      invited: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [meetupRsvps.meetupId, meetupRsvps.userId],
      set: { answer: input.answer, updatedAt: now },
    });

  const meetup = await hydrateOne(deps, rootView(row), actorId);
  if (row.visibility !== "invited")
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "meetup.rsvp_changed",
      v: BUS_EVENT_VERSION,
      t: now.getTime(),
      spaceId: row.spaceId,
      data: { meetupId: row.id, counts: meetup.rsvpCounts },
    });
  return meetup;
}

export async function listRsvps(
  deps: Pick<Deps, "db">,
  actorId: string,
  meetupId: string,
): Promise<{ items: MeetupRsvp[] }> {
  await getVisibleMeetupRow(deps, actorId, meetupId);
  const rows = await deps.db
    .select({ rsvp: meetupRsvps, user: users })
    .from(meetupRsvps)
    .innerJoin(users, eq(users.id, meetupRsvps.userId))
    .where(eq(meetupRsvps.meetupId, meetupId))
    .orderBy(desc(meetupRsvps.updatedAt));

  return {
    items: rows
      .filter(
        (
          r,
        ): r is {
          rsvp: typeof r.rsvp & { answer: NonNullable<typeof r.rsvp.answer> };
          user: typeof r.user;
        } => r.rsvp.answer !== null,
      )
      .map((r) => ({
        user: toUserSummary(r.user),
        answer: r.rsvp.answer,
        updatedAt: r.rsvp.updatedAt.toISOString(),
      })),
  };
}
