import { can } from "@xom/core/rules";
import { dayIndex, dayStart } from "@xom/core/rules/time";
import type { Db } from "@xom/db";
import { NpcProposal, type NpcReply } from "@xom/protocol";
import { getFund, getMeetup, listMeetups, listRsvps, reservedNpcRooms } from "@xom/services";

type Room = { roomId: string; name: string; available: boolean };

const ACTION_TEXT = {
  create: "tạo sự kiện",
  update: "sửa sự kiện",
  cancel: "huỷ sự kiện",
  rsvp: "trả lời",
} satisfies Record<NpcProposal["action"], string>;
const ANSWER_TEXT = { yes: "Tham gia", maybe: "Có thể", no: "Không" } satisfies Record<
  NonNullable<NpcProposal["answer"]>,
  string
>;

function localTime(instant: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${part("day")}/${part("month")}/${part("year")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

export function describeProposal(
  { action, answer, event }: Pick<NpcProposal, "action" | "answer" | "event">,
  timeZone: string,
  roomName?: string,
) {
  const from = localTime(event.startsAt, timeZone);
  const to = localTime(event.endsAt, timeZone);
  const when =
    from.date === to.date
      ? `${from.time}–${to.time} ngày ${from.date}`
      : `${from.time} ngày ${from.date} – ${to.time} ngày ${to.date}`;
  const what =
    action === "rsvp" && answer
      ? `${ACTION_TEXT.rsvp} ${ANSWER_TEXT[answer]} cho sự kiện`
      : ACTION_TEXT[action];
  const where = roomName ? `, ${roomName}` : "";
  return `Mình đề xuất ${what} «${event.title}», ${when}${where}. Bạn kiểm tra lại thông tin rồi xác nhận nhé.`;
}

export async function reception(
  ctx: {
    db: Db;
    role: Parameters<typeof can>[0];
    id: string;
    spaceId: string;
    now: number;
    tz: string;
    rooms: Room[];
    reply: Partial<NpcReply>;
  },
  name: string,
  args: Record<string, unknown>,
) {
  const { db, id, spaceId, now, tz, rooms, reply } = ctx;
  const calendar = { db, clock: { now: () => new Date(now) } };
  if (name === "get_space_fund") return { content: JSON.stringify(await getFund({ db }, id, spaceId)) };
  if (name === "get_events" || name === "find_available_room") {
    const today = dayIndex(now, tz);
    const begin = new Date(typeof args.from === "string" ? args.from : dayStart(today, tz));
    const end = new Date(typeof args.to === "string" ? args.to : dayStart(today + 1, tz));
    if (!(end > begin) || end.getTime() - begin.getTime() > 93 * 86400000)
      return { content: "Khoảng thời gian không hợp lệ.", done: true };
    if (name === "find_available_room") {
      const busy = await reservedNpcRooms(db, spaceId, id, begin, end);
      return { content: JSON.stringify(rooms.filter((room) => room.available && !busy.has(room.roomId))) };
    }
    const { items } = await listMeetups(calendar, id, spaceId, {
      from: begin.toISOString(),
      to: end.toISOString(),
    });
    return {
      content: JSON.stringify(
        items
          .filter(
            (m) =>
              !m.cancelledAt &&
              Date.parse(m.endsAt) > begin.getTime() &&
              Date.parse(m.startsAt) < end.getTime(),
          )
          .slice(0, 40)
          .map(({ meetupId, title, startsAt, endsAt, zoneId, myRsvp, host }) => ({
            meetupId,
            title,
            startsAt,
            endsAt,
            zoneId,
            myRsvp,
            host: host.displayName,
            createdByMe: host.userId === id,
          })),
      ),
    };
  }
  const action = (
    {
      create_event: "create",
      update_event: "update",
      cancel_event: "cancel",
      rsvp_event: "rsvp",
      get_event_details: "details",
    } as Record<string, string>
  )[name];
  if (!action) throw new Error("Unknown event operation");
  const existing = action === "create" ? undefined : await getMeetup(calendar, id, String(args.meetupId));
  if (existing && (existing.spaceId !== spaceId || existing.cancelledAt))
    return { content: "Sự kiện không khả dụng.", done: true };
  if (action === "details" && existing) {
    const rsvps = await listRsvps({ db }, id, existing.meetupId);
    return {
      content: JSON.stringify({
        event: { ...existing, host: existing.host.displayName, createdByMe: existing.host.userId === id },
        responses: rsvps.items.slice(0, 50).map(({ user, answer }) => ({
          name: user.displayName,
          isMe: user.userId === id,
          answer,
        })),
      }),
    };
  }
  if (
    (action === "create" && !can(ctx.role, "meetup.create")) ||
    ((action === "update" || action === "cancel") &&
      !can(ctx.role, "meetup.update", { isAuthor: existing?.host.userId === id }))
  )
    return { content: "Bạn chưa có quyền thực hiện thao tác này.", done: true };
  const changes = Object.fromEntries(
    Object.entries(args).filter(([field]) =>
      ["title", "description", "kind", "startsAt", "endsAt", "zoneId", "reserveZone"].includes(field),
    ),
  );
  const event = {
    description: "",
    kind: "meeting",
    visibility: "members",
    zoneId: null,
    reserveZone: false,
    ...existing,
    ...(action === "create" || action === "update" ? changes : {}),
  };
  const proposal = NpcProposal.safeParse({
    action,
    meetupId: existing?.meetupId,
    answer: args.answer,
    changedFields: action === "update" ? Object.keys(changes) : undefined,
    event,
  });
  if (!proposal.success || (action === "rsvp" && !proposal.data.answer))
    return { content: "Cần thêm thông tin để chuẩn bị sự kiện. Hãy kiểm tra lại thời gian, tên và phòng." };
  const e = proposal.data.event;
  if (action === "create" || action === "update") {
    if (e.reserveZone && !can(ctx.role, "meetup.reserve_zone"))
      return { content: "Bạn chưa có quyền giữ phòng.", done: true };
    if (Date.parse(e.startsAt) >= Date.parse(e.endsAt) || (e.reserveZone && !e.zoneId))
      return { content: "Kiểm tra lại thời gian và phòng cần giữ." };
    if (e.zoneId && !rooms.some((r) => r.roomId === e.zoneId && r.available))
      return { content: "Phòng này chưa mở hoặc không khả dụng.", done: true };
  }
  reply.proposal = proposal.data;
  const roomName = rooms.find((r) => r.roomId === e.zoneId)?.name;
  return { content: describeProposal(proposal.data, tz, roomName), done: true };
}
