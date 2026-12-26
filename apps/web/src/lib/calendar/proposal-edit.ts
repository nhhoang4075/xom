import type { NpcProposal, UpdateMeetupRequest } from "@xom/protocol";
import { zonedInstant, zonedParts } from "./zoned-time.ts";

type ProposalEvent = NpcProposal["event"];

export function proposalInstant(original: string, date: string, time: string, timeZone: string): string {
  const shown = zonedParts(Date.parse(original), timeZone);
  if (date === shown.date && time === shown.time) return original;
  const parsed = zonedInstant(date, time, timeZone);
  if (!parsed) throw new Error("Kiểm tra lại ngày giờ sự kiện.");
  const kept = zonedParts(parsed.getTime(), timeZone);
  if (date !== kept.date || time !== kept.time) throw new Error("Ngày giờ không hợp lệ ở múi giờ của xóm.");
  return parsed.toISOString();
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
