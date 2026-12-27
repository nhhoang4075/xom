"use client";

import type { UserSummary } from "@xom/protocol";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import type { ChatDraft } from "#src/hooks/use-chat-draft.ts";
import type { DmPage } from "#src/hooks/use-dm-threads.ts";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { uploadPrivateChatImage } from "#src/lib/chat/private-image-upload.ts";
import { ChatComposer } from "./chat-composer.tsx";
import { ChatMessageList } from "./chat-message-list.tsx";
import styles from "./dm-conversation.module.css";
import { DmLoadStatus } from "./dm-load-status.tsx";

export function DmConversation({
  user,
  selfUserId,
  onUploading,
  messages,
  page,
  error,
  draft,
  onSend,
  onDelete,
}: {
  user: UserSummary;
  selfUserId: string;
  onUploading: (busy: boolean) => void;
  messages: readonly ChatListMessage[];
  page: DmPage;
  error: string | null;
  draft: ChatDraft;
  onSend?: ((chatImageIds?: readonly string[]) => void) | undefined;
  onDelete: (id: string) => void;
}) {
  const { files, error: imageError, setError: setImageError } = draft;
  const [busy, setBusy] = useState(false);
  const uploading = useRef(false);
  const uploaded = useRef(new WeakMap<File, string>());
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      onUploading(false);
    };
  }, [onUploading]);

  async function send() {
    if (!onSend || uploading.current) return;
    if (!files.length) {
      onSend();
      return;
    }
    uploading.current = true;
    setBusy(true);
    onUploading(true);
    setImageError(null);
    try {
      const chatImageIds: string[] = [];
      for (const file of files) {
        let chatImageId = uploaded.current.get(file);
        if (!chatImageId) {
          chatImageId = await uploadPrivateChatImage(file, { channel: "dm", toUserId: user.userId });
          uploaded.current.set(file, chatImageId);
        }
        chatImageIds.push(chatImageId);
      }
      if (live.current) {
        onSend(chatImageIds);
        for (const file of files) uploaded.current.delete(file);
      }
    } catch (error) {
      if (live.current) setImageError(error instanceof Error ? error.message : "Không tải được ảnh.");
    } finally {
      uploading.current = false;
      if (live.current) {
        setBusy(false);
        onUploading(false);
      }
    }
  }

  return (
    <>
      <div className={styles.header}>
        <Avatar userId={user.userId} displayName={user.displayName} photoKey={user.photoKey} size={24} />
        <span className={styles.name}>{user.displayName}</span>
      </div>
      <ChatMessageList
        messages={messages}
        selfUserId={selfUserId}
        canDeleteOthers={false}
        loading={page.status === "loading"}
        loadOlder={page.cursor ? page.load : undefined}
        loadFailed={page.status === "failed"}
        emptyTitle="Chưa có tin nhắn"
        emptyHint={`Bắt đầu cuộc trò chuyện với ${user.displayName}.`}
        onDelete={onDelete}
        scrollKey={user.userId}
      />
      <DmLoadStatus page={page} target="messages" />
      {error ? <p className={styles.error}>{error}</p> : null}
      {imageError ? (
        <p role="alert" className={styles.error}>
          {imageError}
        </p>
      ) : null}
      <ChatComposer
        draft={draft}
        attachmentsEnabled={!!onSend}
        onSubmit={() => void send()}
        placeholder={onSend ? `Nhắn cho ${user.displayName}` : "Gửi tin trực tiếp sẽ mở sau"}
        disabled={!onSend || busy}
      />
    </>
  );
}
