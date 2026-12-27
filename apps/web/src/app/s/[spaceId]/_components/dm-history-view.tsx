"use client";

import type { UserSummary } from "@xom/protocol";
import { useEffect, useState } from "react";
import type { ChatDraft } from "#src/hooks/use-chat-draft.ts";
import { useDmSend } from "#src/hooks/use-dm-send.ts";
import { useDmThreadHistory, type useDmThreads, useDmUnread } from "#src/hooks/use-dm-threads.ts";
import { api } from "#src/lib/api/endpoints.ts";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { formatChatError } from "#src/lib/world/chat-error.ts";
import type { DmThreadStore } from "#src/lib/world/dm-thread-store.ts";
import { DmConversation } from "./chat/dm-conversation.tsx";
import { DmLoadStatus } from "./chat/dm-load-status.tsx";
import { DmThreadList } from "./chat/dm-thread-list.tsx";

export function DmHistoryView({
  draft,
  selfUserId,
  onUploading,
  selfDisplayName,
  store,
  onSend,
  onOpenUser,
  visible,
  threadList,
  openUser,
}: {
  draft: ChatDraft;
  selfUserId: string;
  onUploading: (busy: boolean) => void;
  selfDisplayName: string;
  store: DmThreadStore;
  onSend: (toUserId: string, text: string, clientMsgId: string, chatImageIds: readonly string[]) => boolean;
  onOpenUser: (user: UserSummary) => void;
  visible: boolean;
  threadList: ReturnType<typeof useDmThreads>;
  openUser: { user: UserSummary; nonce: number } | null;
}) {
  const selectedUser = openUser?.user ?? null;
  const [actionError, setActionError] = useState<string | null>(null);
  const history = useDmThreadHistory(store, selectedUser, visible);
  const unread = useDmUnread(store);
  const viewingId = visible && selectedUser ? selectedUser.userId : null;
  useEffect(() => {
    store.setViewing(viewingId);
    return () => store.setViewing(null);
  }, [store, viewingId]);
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
      if (!draft.text.trim() && !chatImageIds.length) return;
      dmSend.send(draft.text, chatImageIds);
      draft.clear();
    }

    return (
      <DmConversation
        key={selectedUser.userId}
        user={selectedUser}
        onUploading={onUploading}
        selfUserId={selfUserId}
        messages={messages}
        page={history.page}
        error={actionError}
        draft={draft}
        onSend={send}
        onDelete={(chatMessageId) => void removeMessage(chatMessageId)}
      />
    );
  }

  return (
    <>
      <DmThreadList
        threads={threadList.threads}
        page={threadList.page}
        unread={unread}
        onOpen={(thread) => onOpenUser(thread.withUser)}
      />
      <DmLoadStatus page={threadList.page} target="threads" />
    </>
  );
}
