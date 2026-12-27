"use client";

import type { ChatMessageV2Dto, Member } from "@xom/protocol";
import { useEffect, useState } from "react";
import styles from "#src/app/s/[spaceId]/_components/chat-panel.module.css";
import { api } from "#src/lib/api/endpoints.ts";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { ChatMessageList } from "./chat-message-list.tsx";

const PAGE_SIZE = 50;

export function ChannelMessages({
  spaceId,
  zoneId,
  model,
  members,
  canDeleteOthers,
  onRetry,
  deletedIds,
  onDelete,
}: {
  spaceId: string;
  zoneId: string | null;
  model: WorldModel;
  members: readonly Member[];
  canDeleteOthers: boolean;
  onRetry: (clientMsgId: string) => void;
  deletedIds: ReadonlySet<string>;
  onDelete: (id: string) => Promise<void>;
}) {
  const channel = zoneId ? "zone" : "space";
  const [history, setHistory] = useState<ChatMessageV2Dto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const names = new Map(members.map((m) => [m.user.userId, m.user.displayName]));
  for (const a of model.avatars.values()) names.set(a.userId, a.displayName);
  const photos = new Map(members.map((m) => [m.user.userId, m.user.photoKey]));

  useEffect(() => {
    let active = true;
    api
      .listSpaceChat(spaceId, {
        channel,
        ...(zoneId ? { zoneId } : {}),
        limit: PAGE_SIZE,
      })
      .then((res) => {
        if (!active) return;
        setHistory([...res.items].reverse());
        setNextCursor(res.nextCursor);
      })
      .catch((e) => {
        if (!active) return;
        setHistoryError(e instanceof Error ? e.message : "Không tải được lịch sử chat.");
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [spaceId, channel, zoneId]);

  const liveShown = model.chat.filter((c) =>
    channel === "zone" ? c.channel === "zone" && c.zoneId === zoneId : c.channel === "space",
  );
  const nameOf = (ids: readonly string[]) =>
    ids.map((id) => names.get(id)).filter((name): name is string => name !== undefined);
  const pendingShown = model.pendingChat.filter((c) =>
    channel === "zone" ? c.channel === "zone" && c.zoneId === zoneId : c.channel === "space",
  );
  const seen = new Set<string>();
  const combined: ChatListMessage[] = [];
  for (const item of history) {
    if (seen.has(item.chatMessageId)) continue;
    seen.add(item.chatMessageId);
    combined.push({
      id: item.chatMessageId,
      senderId: item.sender.userId,
      senderName: item.sender.displayName,
      senderPhotoKey: item.sender.photoKey,
      text: item.text,
      fileIds: item.fileIds,
      chatImageIds: item.chatImageIds,
      sentAt: Date.parse(item.createdAt),
      deleted: deletedIds.has(item.chatMessageId) || model.removedChatIds.has(item.chatMessageId),
      mentionNames: nameOf(item.mentions),
      mentionAll: item.mentionAll,
    });
  }
  for (const c of liveShown) {
    if (seen.has(c.chatMessageId)) continue;
    seen.add(c.chatMessageId);
    combined.push({
      id: c.chatMessageId,
      senderId: c.senderId,
      senderName: names.get(c.senderId) ?? "Ai đó",
      senderPhotoKey: photos.get(c.senderId) ?? null,
      text: c.text,
      fileIds: c.fileIds,
      chatImageIds: c.chatImageIds,
      sentAt: c.t,
      deleted: deletedIds.has(c.chatMessageId),
      mentionNames: nameOf(c.mentions),
      mentionAll: c.mentionAll,
    });
  }
  for (const pending of pendingShown) {
    combined.push({
      id: `pending:${pending.clientMsgId}`,
      senderId: pending.senderId,
      senderName: names.get(pending.senderId) ?? "Bạn",
      senderPhotoKey: photos.get(pending.senderId) ?? null,
      text: pending.text,
      fileIds: pending.fileIds,
      chatImageIds: pending.chatImageIds,
      sentAt: pending.createdAt,
      canDelete: false,
      mentionNames: nameOf(pending.mentions),
      mentionAll: pending.mentionAll,
      sendStatus:
        pending.status === "sending"
          ? { kind: "sending" }
          : { kind: "failed", onRetry: () => onRetry(pending.clientMsgId) },
    });
  }

  async function loadOlder() {
    if (!nextCursor || loadingHistory) return;
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await api.listSpaceChat(spaceId, {
        channel,
        ...(zoneId ? { zoneId } : {}),
        cursor: nextCursor,
        limit: PAGE_SIZE,
      });
      setHistory((prev) => [...[...res.items].reverse(), ...prev]);
      setNextCursor(res.nextCursor);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Không tải thêm được lịch sử.");
    } finally {
      setLoadingHistory(false);
    }
  }

  async function removeMessage(chatMessageId: string) {
    try {
      await onDelete(chatMessageId);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Không xoá được tin nhắn.");
    }
  }

  return (
    <>
      <ChatMessageList
        messages={combined}
        selfUserId={model.selfUserId}
        canDeleteOthers={canDeleteOthers}
        loading={loadingHistory}
        loadOlder={nextCursor ? () => void loadOlder() : undefined}
        emptyTitle="Chưa có tin nhắn"
        emptyHint={channel === "zone" ? "Hãy chào mọi người trong phòng." : "Hãy chào cả xóm."}
        onDelete={(id) => void removeMessage(id)}
        scrollKey={channel}
        dividerAfterId={zoneId ? model.lastChatBeforeEntry.get(zoneId) : undefined}
      />
      {historyError ? <p className={styles.error}>{historyError}</p> : null}
    </>
  );
}
