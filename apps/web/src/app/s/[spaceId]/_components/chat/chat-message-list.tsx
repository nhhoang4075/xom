"use client";

import { Button, Icon } from "@xom/ui";
import { Flag, MessageCircle, Trash2 } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { ReportDialog } from "#src/components/report-dialog.tsx";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { formatChatTime } from "#src/lib/chat/format-chat-time.ts";
import { groupMessages } from "#src/lib/chat/group-messages.ts";
import { MENTION_ALL_NAME } from "#src/lib/chat/mention-text.ts";
import { ChatImage, ChatImageSkeleton } from "./chat-image.tsx";
import styles from "./chat-message-list.module.css";
import { ChatScrollArea } from "./chat-scroll-area.tsx";
import { DeleteMessageDialog } from "./delete-message-dialog.tsx";
import { MessageText } from "./message-text.tsx";

export function ChatMessageList({
  messages,
  selfUserId,
  canDeleteOthers,
  loading,
  loadOlder,
  loadFailed,
  emptyTitle,
  emptyHint,
  onDelete,
  scrollKey,
  dividerAfterId,
}: {
  messages: readonly ChatListMessage[];
  selfUserId: string;
  canDeleteOthers: boolean;
  loading: boolean;
  loadOlder?: (() => void) | undefined;
  loadFailed?: boolean;
  emptyTitle: string;
  emptyHint: string;
  onDelete: (id: string) => void;
  scrollKey: string | number;
  dividerAfterId?: string | undefined;
}): ReactNode {
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const grouped = groupMessages(messages);

  return (
    <ChatScrollArea key={scrollKey} loading={loading} loadOlder={loadOlder} loadFailed={loadFailed}>
      {!loading && !loadFailed && grouped.length === 0 ? (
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
        const imageCount = (message.fileIds?.length ?? 0) + (message.chatImageIds?.length ?? 0);
        const removable = !message.deleted && message.canDelete !== false && (mine || canDeleteOthers);
        return (
          <Fragment key={message.id}>
            <div
              className={styles.row}
              data-mine={mine || undefined}
              data-starts={message.startsGroup || undefined}
              data-ends={message.endsGroup || undefined}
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
                <div className={styles.bubbleRow} data-chat-bubble>
                  {message.deleted ? (
                    <p className={styles.removed}>Tin đã bị xoá</p>
                  ) : (
                    <div
                      className={styles.bubble}
                      data-all={message.mentionAll || undefined}
                      data-images={imageCount > 0 || undefined}
                      style={message.sendStatus?.kind === "sending" ? { opacity: 0.6 } : undefined}
                    >
                      {imageCount > 0 ? (
                        <div className={styles.imageGrid} data-count={imageCount}>
                          {message.fileIds?.map((fileId) => (
                            <ChatImage key={fileId} fileId={fileId} single={imageCount === 1} />
                          ))}
                          {message.chatImageIds?.map((chatImageId) =>
                            message.sendStatus ? (
                              <ChatImageSkeleton key={chatImageId} single={imageCount === 1} />
                            ) : (
                              <ChatImage
                                key={chatImageId}
                                chatMessageId={message.id}
                                chatImageId={chatImageId}
                                single={imageCount === 1}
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
                  {!mine && !message.deleted && !message.sendStatus ? (
                    <Button
                      type="button"
                      variant="icon"
                      size="sm"
                      className={styles.action}
                      aria-label="Báo cáo tin nhắn"
                      tooltip="Báo cáo tin nhắn"
                      onClick={() => setReporting(message.id)}
                    >
                      <Icon icon={Flag} size={16} />
                    </Button>
                  ) : null}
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
                {message.sendStatus?.kind === "sending" ? (
                  <span className={styles.time}>Đang gửi</span>
                ) : null}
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
            {message.id === dividerAfterId ? <p className={styles.divider}>Tin trước khi bạn vào</p> : null}
          </Fragment>
        );
      })}
      <DeleteMessageDialog
        open={pendingDelete !== null}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete);
          setPendingDelete(null);
        }}
      />
      {reporting ? (
        <ReportDialog targetKind="chat_message" targetId={reporting} onClose={() => setReporting(null)} />
      ) : null}
    </ChatScrollArea>
  );
}
