import { MAX_CHAT_MENTIONS } from "@xom/protocol";
import type { CHAT_CHANNELS } from "@xom/protocol/enums";
import { canEnterPrivateZone, type Role } from "./zone.ts";

type ChatChannel = (typeof CHAT_CHANNELS)[number];

export type MentionMember = { role: Role; zoneAccess: ReadonlySet<string> };

export function validateChatMentionAll(input: {
  channel: ChatChannel;
  mentionAll?: boolean;
  role: Role;
}): "forbidden" | "validation_failed" | null {
  if (!(input.mentionAll ?? false)) return null;
  if (input.channel === "dm") return "validation_failed";
  if (input.role !== "owner" && input.role !== "admin") return "forbidden";
  return null;
}

export function validateChatMentions(input: {
  channel: ChatChannel;
  mentions: readonly string[];
  senderId: string;
  members: ReadonlyMap<string, MentionMember>;
  privateZoneId: string | null;
}): string[] | null {
  if (input.mentions.length > MAX_CHAT_MENTIONS || (input.channel === "dm" && input.mentions.length > 0))
    return null;
  const mentions: string[] = [];
  const seen = new Set<string>();
  for (const userId of input.mentions) {
    if (userId === input.senderId || seen.has(userId)) continue;
    seen.add(userId);
    const member = input.members.get(userId);
    if (!member) continue;
    if (input.privateZoneId && !canEnterPrivateZone(member.role, member.zoneAccess.has(input.privateZoneId)))
      continue;
    mentions.push(userId);
  }
  return mentions;
}
