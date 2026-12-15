import { dayIndex, dayStart } from "@xom/core/rules/time";
import { type Db, schema } from "@xom/db";
import { and, eq, gt, isNotNull, isNull, lte } from "drizzle-orm";
import { listMeetups } from "#src/calendar/meetups.ts";
import { forbidden } from "#src/shared/errors.ts";
import { effectiveSpaceTimezone } from "#src/spaces/space-timezone.ts";
import { requireMember } from "#src/spaces/spaces.ts";

export async function listNpcBusyZones(db: Db, spaceId: string, now: number): Promise<string[]> {
  const { meetups } = schema;
  const at = new Date(now);
  const rows = await db
    .selectDistinct({ zoneId: meetups.zoneId })
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        isNotNull(meetups.zoneId),
        isNull(meetups.cancelledAt),
        lte(meetups.startsAt, at),
        gt(meetups.endsAt, at),
      ),
    );
  return rows.map((row) => row.zoneId).filter((id) => id !== null);
}

export async function getNpcSchedule(db: Db, spaceId: string, userId: string, now: number): Promise<string> {
  const { space, role } = await requireMember({ db }, spaceId, userId);
  if (role === "guest") throw forbidden();
  const timeZone = effectiveSpaceTimezone(space, now) ?? "UTC";
  const day = dayIndex(now, timeZone);
  const start = dayStart(day, timeZone);
  const end = dayStart(day + 1, timeZone);
  const { items } = await listMeetups({ db }, userId, spaceId, {
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString(),
  });
  const today = items.filter(
    (item) => !item.cancelledAt && Date.parse(item.endsAt) > start && Date.parse(item.startsAt) < end,
  );
  const date = new Intl.DateTimeFormat("vi-VN", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const time = new Intl.DateTimeFormat("vi-VN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const heading = `Lịch ngày ${date.format(now)} · ${timeZone}`;
  if (!today.length) return `${heading}\nHôm nay chưa có sự kiện nào.`;
  const lines = today.slice(0, 6).map((item) => {
    const from = Date.parse(item.startsAt);
    const to = Date.parse(item.endsAt);
    const left = time.format(from) + (from < start ? " (hôm qua)" : "");
    const right = time.format(to) + (to >= end ? " (ngày mai)" : "");
    const title = Array.from(item.title.trim().replace(/\s+/g, " "));
    const label = title.length > 72 ? `${title.slice(0, 71).join("")}…` : title.join("");
    return `${left}–${right}  ${label}`;
  });
  if (today.length > lines.length) lines.push(`Còn ${today.length - lines.length} sự kiện khác trong Lịch.`);
  return [heading, ...lines].join("\n");
}
