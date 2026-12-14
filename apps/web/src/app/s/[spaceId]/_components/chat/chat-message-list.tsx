"use client";

import { Button, Icon } from "@xom/ui";
import { MessageCircle, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { formatChatTime } from "#src/lib/chat/format-chat-time.ts";
import { groupMessages } from "#src/lib/chat/group-messages.ts";
import { MENTION_ALL_NAME } from "#src/lib/chat/mention-text.ts";
import { ChatImage } from "./chat-image.tsx";
import styles from "./chat-message-list.module.css";
import { DeleteMessageDialog } from "./delete-message-dialog.tsx";
import { MessageText } from "./message-text.tsx";

export function ChatMessageList({
  messages,
  selfUserId,
  canDeleteOthers,
  loading,
  loadOlder,
  emptyTitle,
  emptyHint,
  onDelete,
  scrollKey,
}: {
  messages: readonly ChatListMessage[];
  selfUserId: string;
  canDeleteOthers: boolean;
  loading: boolean;
  loadOlder?: (() => void) | undefined;
  emptyTitle: string;
  emptyHint: string;
  onDelete: (id: string) => void;
  scrollKey: string | number;
}): ReactNode {
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const grouped = groupMessages(messages);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the list grows or the conversation changes
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, scrollKey]);

  return (
    <div className={styles.list} data-testid="messages">
      {loadOlder ? (
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={loadOlder}>
          {loading ? "Đang tải…" : "Tải thêm tin cũ"}
        </Button>
      ) : null}
      {!loading && grouped.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <Icon icon={MessageCircle} size={24} />
          </span>
          <p className={styles.emptyTitle}>{emptyTitle}</p>
          <p className={styles.emptyHint}>{emptyHint}</p>
        </div>
      ) : null}
      {grouped.map((message) => {
        const mine = message.senderId === selfUserId;
        const removable = !message.deleted && message.canDelete !== false && (mine || canDeleteOthers);
        return (
          <div
            className={styles.row}
            data-mine={mine || undefined}
            data-starts={message.startsGroup || undefined}
            data-ends={message.endsGroup || undefined}
            key={message.id}
          >
            <span className={styles.photo}>
              {mine || !message.startsGroup ? null : (
                <Avatar
                  userId={message.senderId}
                  displayName={message.senderName}
                  photoKey={message.senderPhotoKey ?? null}
                  size={24}
                />
              )}
            </span>
            <div className={styles.body}>
              {message.startsGroup ? (
                <span className={styles.meta}>
                  {mine ? null : <span className={styles.author}>{message.senderName}</span>}
                  {message.sentAt === null ? null : (
                    <time className={styles.time} dateTime={new Date(message.sentAt).toISOString()}>
                      {formatChatTime(message.sentAt)}
                    </time>
                  )}
                </span>
              ) : null}
              <div className={styles.bubbleRow}>
                {message.deleted ? (
                  <p className={styles.removed}>Tin đã bị xoá</p>
                ) : (
                  <div
                    className={styles.bubble}
                    data-all={message.mentionAll || undefined}
                    data-images={
                      (message.fileIds?.length ?? 0) + (message.chatImageIds?.length ?? 0) > 0 || undefined
                    }
                    style={message.sendStatus?.kind === "sending" ? { opacity: 0.6 } : undefined}
                  >
                    {(message.fileIds?.length ?? 0) > 0 || (message.chatImageIds?.length ?? 0) > 0 ? (
                      <div
                        className={styles.imageGrid}
                        data-count={(message.fileIds?.length ?? 0) + (message.chatImageIds?.length ?? 0)}
                      >
                        {message.fileIds?.map((fileId) => (
                          <ChatImage key={fileId} fileId={fileId} />
                        ))}
                        {message.chatImageIds?.map((chatImageId) =>
                          message.sendStatus ? (
                            <span key={chatImageId}>Ảnh trong tin nhắn</span>
                          ) : (
                            <ChatImage
                              key={chatImageId}
                              chatMessageId={message.id}
                              chatImageId={chatImageId}
                            />
                          ),
                        )}
                      </div>
                    ) : null}
                    <span className={styles.caption}>
                      <MessageText
                        text={message.text}
                        names={
                          message.mentionAll
                            ? [...(message.mentionNames ?? []), MENTION_ALL_NAME]
                            : (message.mentionNames ?? [])
                        }
                      />
                    </span>
                  </div>
                )}
                {removable ? (
                  <Button
                    type="button"
                    variant="icon"
                    size="sm"
                    className={styles.action}
                    aria-label="Xoá tin nhắn"
                    tooltip="Xoá tin nhắn"
                    onClick={() => setPendingDelete(message.id)}
                  >
                    <Icon icon={Trash2} size={16} />
                  </Button>
                ) : null}
              </div>
              {message.sendStatus?.kind === "sending" ? <span className={styles.time}>Đang gửi</span> : null}
              {message.sendStatus?.kind === "failed" ? (
                <span className={styles.time}>
                  {message.sendStatus.errorText ? `${message.sendStatus.errorText} ` : null}
                  Chưa gửi được ·{" "}
                  <button type="button" onClick={message.sendStatus.onRetry}>
                    Gửi lại
                  </button>
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
      <div ref={endRef} />
      <DeleteMessageDialog
        open={pendingDelete !== null}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
