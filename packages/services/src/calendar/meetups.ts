import { can, overlaps, validDuration } from "@xom/core/rules";
import { schema } from "@xom/db";
import type {
  CreateMeetupRequest,
  Meetup,
  MeetupRsvp,
  RsvpRequest,
  UpdateMeetupRequest,
} from "@xom/protocol";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { meetups, meetupRsvps, users, zoneAccess, zones } = schema;
type MeetupRow = typeof meetups.$inferSelect;

async function ensureZoneForMeetup(
  deps: Pick<Deps, "db">,
  spaceId: string,
  zoneId: string,
  actorId: string,
  role: "owner" | "admin" | "member" | "guest",
  reserveZone: boolean,
): Promise<void> {
  const [zone] = await deps.db
    .select()
    .from(zones)
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)))
    .limit(1);
  if (!zone) throw notFound("Không tìm thấy phòng.");
  if (!reserveZone) return;

  let hasZoneAccess = zone.privacy !== "private" || role === "owner" || role === "admin";
  if (!hasZoneAccess) {
    const [grant] = await deps.db
      .select({ userId: zoneAccess.userId })
      .from(zoneAccess)
      .where(and(eq(zoneAccess.zoneId, zoneId), eq(zoneAccess.userId, actorId)))
      .limit(1);
    hasZoneAccess = Boolean(grant);
  }
  if (!can(role, "meetup.reserve_zone", { zonePrivacy: zone.privacy, hasZoneAccess })) {
    throw forbidden("Bạn không có quyền giữ chỗ phòng này.");
  }
}

async function ensureNoZoneOverlap(
  deps: Pick<Deps, "db">,
  zoneId: string,
  startsAt: Date,
  endsAt: Date,
  excludeMeetupId?: string,
): Promise<void> {
  const conditions = [
    eq(meetups.zoneId, zoneId),
    eq(meetups.reserveZone, true),
    isNull(meetups.cancelledAt),
    lte(meetups.startsAt, endsAt),
    gte(meetups.endsAt, startsAt),
  ];
  if (excludeMeetupId) conditions.push(ne(meetups.id, excludeMeetupId));

  const candidates = await deps.db
    .select({ startsAt: meetups.startsAt, endsAt: meetups.endsAt })
    .from(meetups)
    .where(and(...conditions));

  const target = { startsAt: startsAt.getTime(), endsAt: endsAt.getTime() };
  for (const c of candidates) {
    if (overlaps(target, { startsAt: c.startsAt.getTime(), endsAt: c.endsAt.getTime() })) {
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

async function getVisibleMeetupRow(
  deps: Pick<Deps, "db">,
  actorId: string,
  meetupId: string,
): Promise<{ row: MeetupRow; role: "owner" | "admin" | "member" | "guest" }> {
  const [row] = await deps.db.select().from(meetups).where(eq(meetups.id, meetupId)).limit(1);
  if (!row) throw notFound("Không tìm thấy sự kiện.");

  const { role } = await requireMember(deps, row.spaceId, actorId);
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
      throw forbidden("Bạn không có quyền xem sự kiện riêng này.");
    }
  }
  return { row, role };
}

/** List meetups in a space within `[from, to]`, filtering `invited` meetups to host, staff, and invitees. */
export async function listMeetups(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  query: { from: string; to: string },
): Promise<{ items: Meetup[] }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  const fromDate = new Date(query.from);
  const toDate = new Date(query.to);

  const rows = await deps.db
    .select()
    .from(meetups)
    .where(and(eq(meetups.spaceId, spaceId), gte(meetups.endsAt, fromDate), lte(meetups.startsAt, toDate)))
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

  return { items: await hydrateMeetups(deps, visible, actorId) };
}

/** Create a new meetup in a space, enforcing duration limits (5m-12h), zone access, and reservation conflicts. */
export async function createMeetup(
  deps: Pick<Deps, "db" | "clock" | "ids">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof CreateMeetupRequest>,
): Promise<Meetup> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "meetup.create")) throw forbidden("Bạn không có quyền tạo sự kiện.");

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (!validDuration(startsAt.getTime(), endsAt.getTime())) {
    throw new AppError("validation_failed", "Thời lượng sự kiện phải từ 5 phút đến 12 giờ.");
  }
  if (input.reserveZone && !input.zoneId) {
    throw new AppError("validation_failed", "Cần chọn phòng khi giữ chỗ.");
  }
  if (input.zoneId) {
    await ensureZoneForMeetup(deps, spaceId, input.zoneId, actorId, role, input.reserveZone);
    if (input.reserveZone) {
      await ensureNoZoneOverlap(deps, input.zoneId, startsAt, endsAt);
    }
  }

  const now = deps.clock.now();
  const id = deps.ids.uuid();
  const [inserted] = await deps.db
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
      reserveZone: input.reserveZone,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (input.visibility === "invited" && input.inviteeIds.length > 0) {
    const uniqueInvitees = [...new Set(input.inviteeIds)];
    await deps.db
      .insert(meetupRsvps)
      .values(
        uniqueInvitees.map((userId) => ({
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

  return hydrateOne(deps, inserted, actorId);
}

/** Get a single meetup by ID. */
export async function getMeetup(deps: Pick<Deps, "db">, actorId: string, meetupId: string): Promise<Meetup> {
  const { row } = await getVisibleMeetupRow(deps, actorId, meetupId);
  return hydrateOne(deps, row, actorId);
}

/** Update a meetup. Only the host or space owner/admin may edit. */
export async function updateMeetup(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  meetupId: string,
  input: z.output<typeof UpdateMeetupRequest>,
): Promise<Meetup> {
  const { row, role } = await getVisibleMeetupRow(deps, actorId, meetupId);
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

  const nextZoneId = input.zoneId !== undefined ? input.zoneId : row.zoneId;
  const nextReserveZone = input.reserveZone !== undefined ? input.reserveZone : row.reserveZone;
  if (nextReserveZone && !nextZoneId) {
    throw new AppError("validation_failed", "Cần chọn phòng khi giữ chỗ.");
  }
  if (nextZoneId) {
    await ensureZoneForMeetup(deps, row.spaceId, nextZoneId, actorId, role, nextReserveZone);
    if (nextReserveZone) {
      await ensureNoZoneOverlap(deps, nextZoneId, nextStartsAt, nextEndsAt, row.id);
    }
  }

  const now = deps.clock.now();
  const [updated] = await deps.db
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
      ...(input.rrule !== undefined ? { rrule: input.rrule } : {}),
      updatedAt: now,
    })
    .where(eq(meetups.id, meetupId))
    .returning();

  return hydrateOne(deps, updated, actorId);
}

/** Cancel a meetup. Only the host or space owner/admin may cancel. */
export async function cancelMeetup(
  deps: Pick<Deps, "db" | "clock">,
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
}

/** Set or update the actor's RSVP answer (`yes`, `maybe`, `no`) for a meetup. */
export async function setRsvp(
  deps: Pick<Deps, "db" | "clock">,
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

  return hydrateOne(deps, row, actorId);
}

/** List all RSVP responses for a meetup. */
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
