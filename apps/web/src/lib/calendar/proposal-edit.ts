import type { NpcProposal, UpdateMeetupRequest } from "@xom/protocol";
import { localDateTime } from "./week.ts";

type ProposalEvent = NpcProposal["event"];

export function localDate(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function localClock(value: string): string {
  const date = new Date(value);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function proposalInstant(original: string, date: string, time: string): string {
  if (date === localDate(original) && time === localClock(original)) return original;
  const parsed = localDateTime(date, time);
  if (!date || !time || !Number.isFinite(parsed.getTime())) throw new Error("Kiểm tra lại ngày giờ sự kiện.");
  const iso = parsed.toISOString();
  if (date !== localDate(iso) || time !== localClock(iso))
    throw new Error("Ngày giờ không hợp lệ ở múi giờ hiện tại.");
  return iso;
}

export function proposalUpdate(proposal: NpcProposal, event: ProposalEvent): UpdateMeetupRequest {
  if (proposal.action !== "update" || !proposal.changedFields)
    throw new Error("Đề xuất đã cũ. Hãy yêu cầu An chuẩn bị lại.");
  const keys = new Set(proposal.changedFields);
  const original = proposal.event;
  for (const key of Object.keys(original) as (keyof ProposalEvent)[]) {
    if (event[key] !== original[key]) keys.add(key);
  }
  if (keys.has("zoneId") && event.zoneId === null) keys.add("reserveZone");
  return Object.fromEntries([...keys].map((key) => [key, event[key]])) as UpdateMeetupRequest;
}
