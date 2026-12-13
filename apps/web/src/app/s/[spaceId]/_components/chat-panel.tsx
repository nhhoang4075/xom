"use client";

import type { ChatMessageDto, Member, Space, UserSummary } from "@xom/protocol";
import { SegmentedControl } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { ChatListMessage, MentionCandidate } from "#src/lib/chat/chat-list-types.ts";
import type { OpenChat } from "#src/lib/notifications/notification-toast.ts";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { ChatComposer } from "./chat/chat-composer.tsx";
import { ChatMessageList } from "./chat/chat-message-list.tsx";
import styles from "./chat-panel.module.css";
import { DmHistoryView } from "./dm-history-view.tsx";

const PAGE_SIZE = 50;

export function ChatPanel({
  spaceId,
  myRole,
  model,
  members,
  dmStore,
  onSend,
  onSendDm,
  onRetry,
  zoneName,
  visible,
  directTarget,
  onActiveChannelChange,
}: {
  spaceId: string;
  myRole: Space["myRole"];
  model: WorldModel;
  members: Member[];
  dmStore: DmThreadStore;
  onSend: (
    channel: "space" | "zone",
    text: string,
    mentions: readonly string[],
    mentionAll: boolean,
  ) => boolean;
  onSendDm: (toUserId: string, text: string, clientMsgId: string) => boolean;
  onRetry: (clientMsgId: string) => void;
  zoneName: string | undefined;
  visible: boolean;
  directTarget: { user: UserSummary; nonce: number } | null;
  onActiveChannelChange: (chat: Pick<OpenChat, "channel" | "zoneId" | "visible">) => void;
}) {
  const lastSentAll = useRef(false);
  const [tab, setTab] = useState<"space" | "zone" | "direct">("space");
  const [text, setText] = useState("");
  const [history, setHistory] = useState<ChatMessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [sendError, setSendError] = useState<string | null>(null);
  useEffect(() => {
    if (directTarget) setTab("direct");
  }, [directTarget]);
  const zoneId = model.selfZoneId;
  const channel: "space" | "zone" | "direct" =
    tab === "direct" ? "direct" : tab === "zone" && zoneId ? "zone" : "space";

  useEffect(() => {
    onActiveChannelChange({ channel, zoneId: channel === "zone" ? zoneId : null, visible });
  }, [channel, onActiveChannelChange, visible, zoneId]);

  const names = new Map(members.map((m) => [m.user.userId, m.user.displayName]));
  for (const a of model.avatars.values()) names.set(a.userId, a.displayName);
  const photos = new Map(members.map((m) => [m.user.userId, m.user.photoKey]));

  useEffect(() => {
    if (!visible || channel === "direct" || !spaceId) return;
    let active = true;
    setLoadingHistory(true);
    setHistoryError(null);
    api
      .listSpaceChat(spaceId, {
        channel,
        ...(channel === "zone" && zoneId ? { zoneId } : {}),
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
  }, [visible, spaceId, channel, zoneId]);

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

  const mentionCandidates: MentionCandidate[] = members
    .filter((m) => m.user.userId !== model.selfUserId)
    .map((m) => ({ userId: m.user.userId, displayName: m.user.displayName, photoKey: m.user.photoKey }));

  async function loadOlder() {
    if (!nextCursor || loadingHistory || channel === "direct") return;
    setLoadingHistory(true);
    try {
      const res = await api.listSpaceChat(spaceId, {
        channel,
        ...(channel === "zone" && zoneId ? { zoneId } : {}),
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
      await api.deleteChatMessage(chatMessageId);
      setDeletedIds((prev) => new Set(prev).add(chatMessageId));
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : "Không xoá được tin nhắn.");
    }
  }

  function send(mentions: readonly string[], mentionAll: boolean) {
    if (channel === "direct") return;
    const t = text.trim();
    if (!t) return;
    lastSentAll.current = mentionAll;
    if (!onSend(channel, t, mentions, mentionAll)) {
      setSendError("Tin nhắn quá dài. Hãy rút ngắn trước khi gửi.");
      return;
    }
    setSendError(null);
    setText("");
  }

  const rejected = model.lastRejected?.refType === "chat:send" ? model.lastRejected : null;
  const canDeleteOthers = myRole === "owner" || myRole === "admin";

  return (
    <>
      <div className={styles.tabs}>
        <SegmentedControl
          className={styles.segmented}
          label="Kênh chat"
          value={channel}
          onValueChange={(next) => setTab(next === "direct" ? "direct" : next === "zone" ? "zone" : "space")}
          options={[
            { value: "zone", label: "Phòng", disabled: !zoneId },
            { value: "space", label: "Xóm" },
            { value: "direct", label: "Trực tiếp" },
          ]}
        />
      </div>
      {channel === "direct" ? (
        <DmHistoryView
          selfUserId={model.selfUserId}
          selfDisplayName={model.self?.displayName ?? ""}
          store={dmStore}
          openUser={directTarget}
          onSend={onSendDm}
          visible={visible && channel === "direct"}
        />
      ) : (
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
          />
          {historyError ? <p className={styles.error}>{historyError}</p> : null}
          {rejected ? (
            <p className={styles.error}>
              {formatChatError(rejected, channel, { mentionAll: lastSentAll.current })}
            </p>
          ) : null}
          {sendError ? <p className={styles.error}>{sendError}</p> : null}
          <ChatComposer
            value={text}
            onChange={setText}
            onSubmit={send}
            candidates={mentionCandidates}
            canMentionAll={canDeleteOthers}
            placeholder={channel === "zone" ? `Nhắn tới ${zoneName ?? "phòng"}` : "Nhắn cả xóm"}
          />
        </>
      )}
    </>
  );
}
