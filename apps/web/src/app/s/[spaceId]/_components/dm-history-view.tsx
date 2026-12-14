"use client";

import type { UserSummary } from "@xom/protocol";
import { useEffect, useState } from "react";
import { useDmSend } from "#src/hooks/use-dm-send.ts";
import { useDmThreadHistory, useDmThreads } from "#src/hooks/use-dm-threads.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import { DmConversation } from "./chat/dm-conversation.tsx";
import { DmThreadList } from "./chat/dm-thread-list.tsx";

export function DmHistoryView({
  selfUserId,
  selfDisplayName,
  store,
  onSend,
  visible,
  openUser,
}: {
  selfUserId: string;
  selfDisplayName: string;
  store: DmThreadStore;
  onSend: (toUserId: string, text: string, clientMsgId: string, chatImageIds: readonly string[]) => boolean;
  visible: boolean;
  openUser: { user: UserSummary; nonce: number } | null;
}) {
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null);
  const [draft, setDraft] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  useEffect(() => {
    if (!openUser) return;
    setSelectedUser(openUser.user);
    setDraft("");
    setActionError(null);
  }, [openUser]);
  const threadList = useDmThreads(visible && selectedUser === null);
  const history = useDmThreadHistory(store, selectedUser, visible);
  const dmSend = useDmSend(store, selectedUser?.userId ?? null, selfDisplayName, onSend);

  async function removeMessage(chatMessageId: string) {
    try {
      await api.deleteChatMessage(chatMessageId);
      store.remove(chatMessageId);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Không xoá được tin nhắn.");
    }
  }

  if (selectedUser) {
    const messages: ChatListMessage[] = history.messages.map((message) => {
      const clientMsgId = message.clientMsgId;
      const sendStatus: ChatListMessage["sendStatus"] =
        message.status === "sent"
          ? undefined
          : message.status === "sending"
            ? { kind: "sending" }
            : {
                kind: "failed",
                ...(message.errorCode === "forbidden"
                  ? {
                      errorText: formatChatError({ refType: "chat:send", code: message.errorCode }, "dm"),
                    }
                  : {}),
                ...(clientMsgId
                  ? { onRetry: () => dmSend.retry(clientMsgId, message.text, message.chatImageIds) }
                  : {}),
              };
      return {
        id: message.chatMessageId ?? clientMsgId ?? "",
        senderId: message.senderId,
        senderName:
          message.senderName ??
          (message.senderId === selfUserId ? selfDisplayName : selectedUser.displayName),
        senderPhotoKey: message.senderId === selfUserId ? null : selectedUser.photoKey,
        text: message.text,
        chatImageIds: message.chatImageIds,
        sentAt: message.createdAt,
        canDelete: message.chatMessageId !== null,
        ...(sendStatus ? { sendStatus } : {}),
      };
    });

    function send(chatImageIds: readonly string[] = []) {
      if (!draft.trim() && !chatImageIds.length) return;
      dmSend.send(draft, chatImageIds);
      setDraft("");
    }

    return (
      <DmConversation
        key={selectedUser.userId}
        user={selectedUser}
        selfUserId={selfUserId}
        messages={messages}
        loading={history.loading}
        error={history.error ?? actionError}
        text={draft}
        onTextChange={setDraft}
        onSend={send}
        onBack={() => {
          setSelectedUser(null);
          setDraft("");
          setActionError(null);
        }}
        onDelete={(chatMessageId) => void removeMessage(chatMessageId)}
        loadOlder={history.cursor ? () => void history.loadOlder() : undefined}
      />
    );
  }

  return (
    <DmThreadList
      threads={threadList.threads}
      loading={threadList.loading}
      error={threadList.error}
      hasMore={threadList.cursor !== null}
      onOpen={(thread) => setSelectedUser(thread.withUser)}
      onLoadMore={() => void threadList.loadMore()}
    />
  );
}
