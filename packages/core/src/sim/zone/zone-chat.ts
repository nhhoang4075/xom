import {
  type MentionMember,
  validateChatMentionAll,
  validateChatMentions,
} from "#src/rules/chat-mentions.ts";
import { CHAT, chatAllowed } from "#src/rules/limits.ts";
import { can } from "#src/rules/permissions.ts";
import type { ZonePrivacy } from "#src/rules/zone.ts";
import { ack, emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import type { ChatMessage, SimResult, SimState, Target } from "#src/sim/space/sim-types.ts";
import { occupantsOf } from "./zone-occupants.ts";

export type ChatHistoryState = Pick<SimState, "zoneChat">;

export type ChatState = ChatHistoryState &
  Pick<SimState, "spaceId" | "newId" | "avatars" | "occupants" | "zones" | "chatSentAt">;

export function seedZoneHistory(
  state: ChatHistoryState,
  zoneId: string,
  messages: readonly ChatMessage[],
): void {
  state.zoneChat.set(zoneId, [...messages]);
}

export function sendChat(
  state: ChatState,
  userId: string,
  m: {
    clientMsgId: string;
    channel: ChatMessage["channel"];
    text: string;
    mentions?: readonly string[];
    mentionAll?: boolean;
    toUserId?: string;
    fileIds?: readonly string[];
    chatImageIds?: readonly string[];
  },
  now: number,
  mentionMembers: ReadonlyMap<string, MentionMember> = new Map(),
  mentionZonePrivacy?: ZonePrivacy,
): SimResult {
  const r = emptyResult();
  const ref = "chat:send";
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
  const text = m.text.trim();
  const fileIds = m.fileIds ?? [];
  const chatImageIds = m.chatImageIds ?? [];
  const hasDuplicateIds =
    new Set(fileIds).size !== fileIds.length || new Set(chatImageIds).size !== chatImageIds.length;
  const hasWrongChannelImages = m.channel === "space" ? chatImageIds.length > 0 : fileIds.length > 0;
  const hasImages = m.channel === "space" ? fileIds.length > 0 : chatImageIds.length > 0;
  if (
    fileIds.length > 5 ||
    chatImageIds.length > 5 ||
    hasDuplicateIds ||
    hasWrongChannelImages ||
    (!text && !hasImages) ||
    text.length > CHAT.maxLength
  )
    return reject(r, userId, ref, { code: "validation_failed", detail: "text" }, m.clientMsgId);
  if ((m.channel === "dm") !== (m.toUserId !== undefined) || m.toUserId === userId)
    return reject(r, userId, ref, { code: "validation_failed", detail: "toUserId" }, m.clientMsgId);
  const mentionAllError = validateChatMentionAll({
    channel: m.channel,
    mentionAll: m.mentionAll,
    role: av.role,
  });
  if (mentionAllError)
    return reject(r, userId, ref, { code: mentionAllError, detail: "mentionAll" }, m.clientMsgId);

  let zoneId: string | null = null;
  let audience: Target;
  if (m.channel === "space") {
    if (!can(av.role, "chat.send_space", { isVisitor: av.isVisitor }))
      return reject(r, userId, ref, { code: "forbidden" }, m.clientMsgId);
    audience = { kind: "space" };
  } else if (m.channel === "zone") {
    zoneId = av.zoneId;
    if (!zoneId || !can(av.role, "chat.send_zone", { isVisitor: av.isVisitor, inZone: true }))
      return reject(r, userId, ref, { code: "not_in_zone" }, m.clientMsgId);
    audience = { kind: "users", userIds: occupantsOf(state, zoneId) };
  } else {
    audience = { kind: "users", userIds: [userId, m.toUserId as string] };
  }

  const mentions = validateChatMentions({
    channel: m.channel,
    mentions: m.mentions ?? [],
    senderId: userId,
    members: mentionMembers,
    privateZoneId:
      zoneId && (mentionZonePrivacy ?? state.zones.get(zoneId)?.privacy) === "private" ? zoneId : null,
  });
  if (!mentions)
    return reject(r, userId, ref, { code: "validation_failed", detail: "mentions" }, m.clientMsgId);

  const sent = (state.chatSentAt.get(userId) ?? []).filter((t) => now - t < CHAT.sustained.windowMs);
  if (!chatAllowed(sent, now)) {
    state.chatSentAt.set(userId, sent);
    return reject(
      r,
      userId,
      ref,
      { code: "rate_limited", retryAfterMs: chatRetryAfter(sent, now) },
      m.clientMsgId,
    );
  }
  sent.push(now);
  state.chatSentAt.set(userId, sent);

  const chatMessage: ChatMessage = {
    chatMessageId: state.newId(),
    channel: m.channel,
    spaceId: m.channel === "dm" ? null : state.spaceId,
    zoneId,
    senderId: userId,
    toUserId: m.toUserId ?? null,
    text,
    mentions,
    mentionAll: m.mentionAll ?? false,
    fileIds: [...fileIds],
    chatImageIds: [...chatImageIds],
    t: now,
  };
  if (zoneId && !chatImageIds.length) {
    const list = state.zoneChat.get(zoneId) ?? [];
    list.push(chatMessage);
    if (list.length > CHAT.zoneHistory.count) list.splice(0, list.length - CHAT.zoneHistory.count);
    state.zoneChat.set(zoneId, list);
  }
  r.out.push({ to: audience, message: { type: "chat:message", chatMessage } });
  r.facts.push({ kind: "chat_sent", chatMessage });
  return ack(r, userId, m.clientMsgId, now, chatMessage.chatMessageId);
}

export function removeChat(
  state: ChatHistoryState,
  m: { chatMessageId: string; channel: "space" | "zone"; zoneId: string | null },
  now: number,
): SimResult {
  const r = emptyResult();
  if (m.zoneId) {
    const list = state.zoneChat.get(m.zoneId);
    if (list)
      state.zoneChat.set(
        m.zoneId,
        list.filter((c) => c.chatMessageId !== m.chatMessageId),
      );
  }
  r.out.push({
    to: { kind: "space" },
    message: { type: "chat:removed", chatMessageId: m.chatMessageId, channel: m.channel, t: now },
  });
  return r;
}

export function zoneHistory(state: ChatHistoryState, zoneId: string, now: number): ChatMessage[] {
  return (state.zoneChat.get(zoneId) ?? [])
    .filter((c) => now - c.t < CHAT.zoneHistory.windowMs)
    .slice(-CHAT.zoneHistory.count);
}

function chatRetryAfter(sent: readonly number[], now: number): number {
  const waits: number[] = [];
  const inBurst = sent.filter((t) => now - t < CHAT.burst.windowMs).sort((a, b) => a - b);
  if (inBurst.length >= CHAT.burst.count)
    waits.push((inBurst[inBurst.length - CHAT.burst.count] ?? now) + CHAT.burst.windowMs - now);
  const inMin = [...sent].sort((a, b) => a - b);
  if (inMin.length >= CHAT.sustained.count)
    waits.push((inMin[inMin.length - CHAT.sustained.count] ?? now) + CHAT.sustained.windowMs - now);
  return Math.max(1, ...waits);
}

export function pruneChatRate(state: Pick<SimState, "chatSentAt">, userId: string, now: number): void {
  const sent = (state.chatSentAt.get(userId) ?? []).filter((t) => now - t < CHAT.sustained.windowMs);
  if (sent.length) state.chatSentAt.set(userId, sent);
  else state.chatSentAt.delete(userId);
}
