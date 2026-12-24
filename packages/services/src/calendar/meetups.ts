import { can, type MeetupOccurrence, overlaps, validDuration, validRepeat } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type {
  CreateMeetupRequest,
  Meetup,
  MeetupRsvp,
  RsvpRequest,
  UpdateMeetupRequest,
} from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, asc, desc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { meetupOccurrences, seriesTouches } from "#src/calendar/meetup-occurrences.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { creatorTimezone, effectiveSpaceTimezone } from "#src/spaces/space-timezone.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { meetups, meetupRsvps, spaceBans, spaceMembers, users, zones } = schema;
type MeetupRow = typeof meetups.$inferSelect;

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

async function ensureZoneForMeetup(
  deps: Pick<Deps, "db">,
  spaceId: string,
  zoneId: string,
  role: "owner" | "admin" | "member" | "guest",
  reserveZone: boolean,
): Promise<void> {
  const [zone] = await deps.db
    .select({ id: zones.id })
    .from(zones)
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)))
    .limit(1);
  if (!zone) throw notFound("Không tìm thấy phòng.");
  if (reserveZone && !can(role, "meetup.reserve_zone")) {
    throw forbidden("Bạn không có quyền giữ chỗ phòng này.");
  }
}

function ensureValidRepeat(startsAt: Date, rrule: string, timeZone: string): void {
  if (!validRepeat({ startsAt: startsAt.getTime(), rrule, timeZone })) {
    throw new AppError(
      "validation_failed",
      "Quy tắc lặp không hợp lệ: chỉ lặp hằng ngày, hằng tuần theo thứ (có thứ của ngày bắt đầu) hoặc hằng tháng, tối đa 52 lần.",
    );
  }
}

function seriesEnd(occurrences: MeetupOccurrence[], rrule: string | null): Date | null {
  const last = occurrences.at(-1);
  return rrule !== null && last ? new Date(last.endsAt) : null;
}

async function meetupTimezone(
  deps: Pick<Deps, "db" | "clock">,
  space: typeof schema.spaces.$inferSelect,
  hostId: string,
): Promise<string> {
  return effectiveSpaceTimezone(space, deps.clock.now().getTime()) ?? (await creatorTimezone(deps, hostId));
}

function rejectDeferredMeetupFeatures(input: {
  autoRhythm?: "25_5" | "50_10" | null;
  createNotes?: boolean;
}): void {
  // TODO(spec/11 S13): implement automatic rhythm and minutes-note creation when their features are available.
  if (input.autoRhythm != null || input.createNotes === true) {
    throw new AppError("validation_failed", "Nhịp chung tự động và ghi chú biên bản chưa được hỗ trợ.");
  }
}

async function ensureInviteesAreMembers(
  deps: Pick<Deps, "db">,
  spaceId: string,
  inviteeIds: string[],
): Promise<string[]> {
  const unique = [...new Set(inviteeIds)];
  if (unique.length === 0) return unique;
  const rows = await deps.db
    .select({ userId: spaceMembers.userId })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.userId, unique)));
  if (rows.length !== unique.length) {
    throw new AppError("validation_failed", "Người được mời phải là thành viên của xóm.");
  }
  return unique;
}

async function lockZone(tx: DbOrTx, zoneId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`meetup_zone:${zoneId}`}, 0))`);
}

async function ensureNoZoneOverlap(
  db: DbOrTx,
  zoneId: string,
  occurrences: MeetupOccurrence[],
  excludeMeetupId?: string,
): Promise<void> {
  const first = occurrences[0];
  const last = occurrences.at(-1);
  if (!first || !last) return;
  const conditions = [
    eq(meetups.zoneId, zoneId),
    eq(meetups.reserveZone, true),
    isNull(meetups.cancelledAt),
    seriesTouches(new Date(first.startsAt), new Date(last.endsAt)),
  ];
  if (excludeMeetupId) conditions.push(ne(meetups.id, excludeMeetupId));

  const candidates = await db
    .select({
      startsAt: meetups.startsAt,
      endsAt: meetups.endsAt,
      rrule: meetups.rrule,
      timezone: meetups.timezone,
    })
    .from(meetups)
    .where(and(...conditions));

  for (const candidate of candidates) {
    const taken = meetupOccurrences(candidate);
    if (occurrences.some((o) => taken.some((t) => overlaps(o, t)))) {
      throw conflict("Phòng đã được giữ chỗ trong khoảng thời gian này.");
    }
  }
}

async function hydrateMeetups(deps: Pick<Deps, "db">, rows: MeetupRow[], actorId: string): Promise<Meetup[]> {
  if (!rows.length) return [];

  const hostIds = [...new Set(rows.map((r) => r.hostId))];
  const meetupIds = rows.map((r) => r.id);

  const [hostRows, rsvpRows] = await Promise.all([
    deps.db.select().from(users).where(inArray(users.id, hostIds)),
    deps.db.select().from(meetupRsvps).where(inArray(meetupRsvps.meetupId, meetupIds)),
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
      autoRhythm: null,
      notesCollabDocId: null,
      rsvpCounts: counts.get(row.id) ?? { yes: 0, maybe: 0, no: 0 },
      myRsvp: myRsvps.get(row.id) ?? null,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

async function hydrateOne(
  deps: Pick<Deps, "db">,
  row: MeetupRow | undefined,
  actorId: string,
): Promise<Meetup> {
  if (!row) throw notFound("Không tìm thấy sự kiện.");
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

function occurrenceRows(row: MeetupRow): MeetupRow[] {
  if (row.rrule === null) return [row];
  return meetupOccurrences(row).map((o) => ({
    ...row,
    startsAt: new Date(o.startsAt),
    endsAt: new Date(o.endsAt),
    cancelledAt: row.cancelledAt !== null && o.endsAt > row.cancelledAt.getTime() ? row.cancelledAt : null,
  }));
}

export async function listMeetups(
  deps: Pick<Deps, "db">,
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
    .flatMap((row) => occurrenceRows(row))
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
  if (input.reserveZone && !input.zoneId) {
    throw new AppError("validation_failed", "Cần chọn phòng khi giữ chỗ.");
  }
  if (input.zoneId) {
    await ensureZoneForMeetup(deps, spaceId, input.zoneId, role, input.reserveZone);
  }
  const invitees =
    input.visibility === "invited" ? await ensureInviteesAreMembers(deps, spaceId, input.inviteeIds) : [];

  const now = deps.clock.now();
  const occurrences = meetupOccurrences({ startsAt, endsAt, rrule: input.rrule, timezone });
  const id = deps.ids.uuid();
  const inserted = await deps.db.transaction(async (tx) => {
    if (input.reserveZone && input.zoneId) {
      await lockZone(tx, input.zoneId);
      await ensureNoZoneOverlap(tx, input.zoneId, occurrences);
    }
    const [row] = await tx
      .insert(meetups)
      .values({
        id,
        spaceId,
        zoneId: input.zoneId,
        hostId: actorId,
        title: input.title,
        description: input.description,
        kind: input.kind,
        visibility: input.visibility,
        startsAt,
        endsAt,
        rrule: input.rrule,
        timezone,
        seriesEndsAt: seriesEnd(occurrences, input.rrule),
        reserveZone: input.reserveZone,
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

  const meetup = await hydrateOne(deps, inserted, actorId);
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

export async function getMeetup(deps: Pick<Deps, "db">, actorId: string, meetupId: string): Promise<Meetup> {
  const { row } = await getVisibleMeetupRow(deps, actorId, meetupId);
  return hydrateOne(deps, row, actorId);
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

  const nextStartsAt = input.startsAt !== undefined ? new Date(input.startsAt) : row.startsAt;
  const nextEndsAt = input.endsAt !== undefined ? new Date(input.endsAt) : row.endsAt;
  if (!validDuration(nextStartsAt.getTime(), nextEndsAt.getTime())) {
    throw new AppError("validation_failed", "Thời lượng sự kiện phải từ 5 phút đến 12 giờ.");
  }
  const nextRrule = input.rrule !== undefined ? input.rrule : row.rrule;
  const nextTimezone =
    row.rrule === null && nextRrule !== null ? await meetupTimezone(deps, space, row.hostId) : row.timezone;
  if (nextRrule !== null) ensureValidRepeat(nextStartsAt, nextRrule, nextTimezone);
  rejectDeferredMeetupFeatures(input);

  const nextZoneId = input.zoneId !== undefined ? input.zoneId : row.zoneId;
  const nextReserveZone = input.reserveZone !== undefined ? input.reserveZone : row.reserveZone;
  if (nextReserveZone && !nextZoneId) {
    throw new AppError("validation_failed", "Cần chọn phòng khi giữ chỗ.");
  }
  if (nextZoneId) {
    await ensureZoneForMeetup(deps, row.spaceId, nextZoneId, role, nextReserveZone);
  }
  const nextVisibility = input.visibility ?? row.visibility;
  const invitees =
    input.inviteeIds !== undefined && nextVisibility === "invited"
      ? await ensureInviteesAreMembers(deps, row.spaceId, input.inviteeIds)
      : undefined;

  const now = deps.clock.now();
  const occurrences = meetupOccurrences({
    startsAt: nextStartsAt,
    endsAt: nextEndsAt,
    rrule: nextRrule,
    timezone: nextTimezone,
  });
  const updated = await deps.db.transaction(async (tx) => {
    if (nextReserveZone && nextZoneId) {
      await lockZone(tx, nextZoneId);
      await ensureNoZoneOverlap(
        tx,
        nextZoneId,
        nextRrule === null ? occurrences : occurrences.filter((o) => o.endsAt > now.getTime()),
        row.id,
      );
    }
    const [next] = await tx
      .update(meetups)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.zoneId !== undefined ? { zoneId: input.zoneId } : {}),
        ...(input.reserveZone !== undefined ? { reserveZone: input.reserveZone } : {}),
        ...(input.startsAt !== undefined ? { startsAt: nextStartsAt } : {}),
        ...(input.endsAt !== undefined ? { endsAt: nextEndsAt } : {}),
        rrule: nextRrule,
        timezone: nextTimezone,
        seriesEndsAt: seriesEnd(occurrences, nextRrule),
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

  const meetup = await hydrateOne(deps, updated, actorId);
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

  const meetup = await hydrateOne(deps, row, actorId);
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
