import { can, type EffectiveOccurrence, type MeetupException, validDuration } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type { Meetup, UpdateMeetupRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { meetupOccurrences, seriesBounds } from "#src/calendar/meetup-occurrences.ts";
import {
  ensureOccurrencesApart,
  getVisibleMeetupRow,
  hydrateOne,
  occurrenceView,
} from "#src/calendar/meetups.ts";
import { ensureZoneForMeetup, reserveZones } from "#src/calendar/zone-reservations.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";

const { meetups } = schema;
type MeetupRow = typeof meetups.$inferSelect;
type EditDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

function findOccurrence(row: MeetupRow, occurrence: string): EffectiveOccurrence {
  const found =
    row.rrule === null ? undefined : meetupOccurrences(row).find((o) => o.occurrence === occurrence);
  if (!found) throw notFound("Không tìm thấy lần lặp này của sự kiện.");
  return found;
}

function withException(row: MeetupRow, exception: MeetupException): MeetupRow {
  const { occurrence } = exception;
  const previous = row.exceptions.find((item) => item.occurrence === occurrence);
  const others = row.exceptions.filter((item) => item.occurrence !== occurrence);
  return { ...row, exceptions: [...others, { ...previous, ...exception }] };
}

async function lockEditable(tx: DbOrTx, meetupId: string, occurrence: string, now: Date) {
  const [row] = await tx.select().from(meetups).where(eq(meetups.id, meetupId)).for("update");
  if (!row) throw notFound("Không tìm thấy sự kiện.");
  const current = findOccurrence(row, occurrence);
  if (current.endsAt <= now.getTime()) throw conflict("Lần lặp này đã kết thúc.");
  return { row, current };
}

async function save(tx: DbOrTx, next: MeetupRow, now: Date): Promise<MeetupRow> {
  const saved = { ...next, ...seriesBounds(next), updatedAt: now };
  const { exceptions, seriesStartsAt, seriesEndsAt, updatedAt } = saved;
  await tx
    .update(meetups)
    .set({ exceptions, seriesStartsAt, seriesEndsAt, updatedAt })
    .where(eq(meetups.id, next.id));
  return saved;
}

async function publishChange(deps: EditDeps, row: MeetupRow, occurrence: EffectiveOccurrence, now: Date) {
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "meetup.updated",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId: row.spaceId,
    data: {
      meetupId: row.id,
      zoneId: occurrence.zoneId,
      startsAt: occurrence.startsAt,
      endsAt: occurrence.endsAt,
    },
  });
}

export async function updateMeetupOccurrence(
  deps: EditDeps,
  actorId: string,
  meetupId: string,
  occurrence: string,
  input: z.output<typeof UpdateMeetupRequest>,
): Promise<Meetup> {
  const { row: visible, role } = await getVisibleMeetupRow(deps, actorId, meetupId);
  if (!can(role, "meetup.update", { isAuthor: visible.hostId === actorId })) {
    throw forbidden("Bạn không có quyền sửa sự kiện này.");
  }
  const seriesOnly = [input.visibility, input.rrule, input.autoRhythm, input.createNotes, input.inviteeIds];
  if (seriesOnly.some((value) => value !== undefined)) {
    throw new AppError(
      "validation_failed",
      "Chỉ sửa được tên, mô tả, loại, phòng và giờ của riêng một lần lặp.",
    );
  }
  const shown = findOccurrence(visible, occurrence);
  await ensureZoneForMeetup(deps, visible.spaceId, role, {
    zoneId: input.zoneId !== undefined ? input.zoneId : shown.zoneId,
    reserveZone: input.reserveZone ?? shown.reserveZone,
  });

  const now = deps.clock.now();
  const { row, changed } = await deps.db.transaction(async (tx) => {
    const { row, current } = await lockEditable(tx, meetupId, occurrence, now);
    if (row.cancelledAt !== null || current.cancelledAt !== null) {
      throw conflict("Không thể sửa sự kiện đã bị huỷ.");
    }
    const { title, description, kind, zoneId, reserveZone, startsAt, endsAt } = input;
    const exception: MeetupException = {
      occurrence,
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(kind !== undefined ? { kind } : {}),
      ...(zoneId !== undefined || reserveZone !== undefined
        ? {
            zoneId: zoneId !== undefined ? zoneId : current.zoneId,
            reserveZone: reserveZone ?? current.reserveZone,
          }
        : {}),
      ...(startsAt !== undefined || endsAt !== undefined
        ? {
            startsAt: startsAt !== undefined ? Date.parse(startsAt) : current.startsAt,
            endsAt: endsAt !== undefined ? Date.parse(endsAt) : current.endsAt,
          }
        : {}),
    };
    const next = withException(row, exception);
    const changed = findOccurrence(next, occurrence);
    if (changed.reserveZone && changed.zoneId === null) {
      throw new AppError("validation_failed", "Cần chọn phòng khi giữ chỗ.");
    }
    if (!validDuration(changed.startsAt, changed.endsAt)) {
      throw new AppError("validation_failed", "Thời lượng sự kiện phải từ 5 phút đến 12 giờ.");
    }
    ensureOccurrencesApart(meetupOccurrences(next));
    await reserveZones(tx, row.spaceId, [changed], row.id);
    return { row: await save(tx, next, now), changed };
  });

  const meetup = await hydrateOne(deps, occurrenceView(row, changed), actorId);
  await publishChange(deps, row, changed, now);
  return meetup;
}

export async function cancelMeetupOccurrence(
  deps: EditDeps,
  actorId: string,
  meetupId: string,
  occurrence: string,
): Promise<void> {
  const { row: visible, role } = await getVisibleMeetupRow(deps, actorId, meetupId);
  if (!can(role, "meetup.update", { isAuthor: visible.hostId === actorId })) {
    throw forbidden("Bạn không có quyền huỷ sự kiện này.");
  }
  const now = deps.clock.now();
  const cancelled = await deps.db.transaction(async (tx) => {
    const { row, current } = await lockEditable(tx, meetupId, occurrence, now);
    if (row.cancelledAt !== null || current.cancelledAt !== null) return null;
    const next = await save(tx, withException(row, { occurrence, cancelledAt: now.getTime() }), now);
    return { row: next, occurrence: findOccurrence(next, occurrence) };
  });
  if (cancelled) await publishChange(deps, cancelled.row, cancelled.occurrence, now);
}
