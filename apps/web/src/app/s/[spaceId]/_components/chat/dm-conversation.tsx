"use client";

import type { UserSummary } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { ChatComposer } from "./chat-composer.tsx";
import { ChatMessageList } from "./chat-message-list.tsx";
import styles from "./dm-conversation.module.css";

export function DmConversation({
  user,
  selfUserId,
  messages,
  loading,
  error,
  text,
  onTextChange,
  onSend,
  onBack,
  onDelete,
  loadOlder,
}: {
  user: UserSummary;
  selfUserId: string;
  messages: readonly ChatListMessage[];
  loading: boolean;
  error: string | null;
  text: string;
  onTextChange: (next: string) => void;
  onSend?: (() => void) | undefined;
  onBack: () => void;
  onDelete: (id: string) => void;
  loadOlder?: (() => void) | undefined;
}) {
  return (
    <>
      <div className={styles.header}>
        <Button
          type="button"
          variant="icon"
          size="sm"
          aria-label="Về danh sách hội thoại"
          tooltip="Hội thoại"
          onClick={onBack}
        >
          <Icon icon={ArrowLeft} size={16} />
        </Button>
        <Avatar userId={user.userId} displayName={user.displayName} photoKey={user.photoKey} size={24} />
        <span className={styles.name}>{user.displayName}</span>
      </div>
      <ChatMessageList
        messages={messages}
        selfUserId={selfUserId}
        canDeleteOthers={false}
        mentionNames={[]}
        loading={loading}
        loadOlder={loadOlder}
        emptyTitle="Chưa có tin nhắn"
        emptyHint={`Bắt đầu cuộc trò chuyện với ${user.displayName}.`}
        onDelete={onDelete}
        scrollKey={user.userId}
      />
      {error ? <p className={styles.error}>{error}</p> : null}
      <ChatComposer
        value={text}
        onChange={onTextChange}
        onSubmit={() => onSend?.()}
        placeholder={onSend ? `Nhắn cho ${user.displayName}` : "Gửi tin trực tiếp sẽ mở sau"}
        disabled={!onSend}
      />
    </>
  );
}
