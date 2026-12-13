"use client";

import { CHAT_IMAGE_CONTENT_TYPES, type UserSummary } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import type { ChatListMessage } from "#src/lib/chat/chat-list-types.ts";
import { isPrivateChatImageFile, uploadPrivateChatImage } from "#src/lib/chat/private-image-upload.ts";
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
  onSend?: ((chatImageId?: string) => void) | undefined;
  onBack: () => void;
  onDelete: (id: string) => void;
  loadOlder?: (() => void) | undefined;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const uploading = useRef(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function selectImage(candidate: File) {
    if (uploading.current) return;
    if (!isPrivateChatImageFile(candidate)) {
      setImageError("Chọn PNG, JPEG, WebP hoặc GIF không quá 25 MB.");
      return;
    }
    setImageError("");
    setFile(candidate);
  }

  async function send() {
    if (!onSend || uploading.current) return;
    if (!file) {
      onSend();
      return;
    }
    uploading.current = true;
    setBusy(true);
    setImageError("");
    try {
      const image = await uploadPrivateChatImage(file, { channel: "dm", toUserId: user.userId });
      if (live.current) {
        onSend(image);
        setFile(null);
      }
    } catch (error) {
      if (live.current) setImageError(error instanceof Error ? error.message : "Không tải được ảnh.");
    } finally {
      uploading.current = false;
      if (live.current) setBusy(false);
    }
  }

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
          disabled={busy}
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
        loading={loading}
        loadOlder={loadOlder}
        emptyTitle="Chưa có tin nhắn"
        emptyHint={`Bắt đầu cuộc trò chuyện với ${user.displayName}.`}
        onDelete={onDelete}
        scrollKey={user.userId}
      />
      {error ? <p className={styles.error}>{error}</p> : null}
      {imageError ? (
        <p role="alert" className={styles.error}>
          {imageError}
        </p>
      ) : null}
      {preview ? (
        <div className={styles.imageDraft}>
          <img src={preview} alt="Ảnh đính kèm riêng" />
          <button type="button" disabled={busy} onClick={() => setFile(null)}>
            Bỏ ảnh
          </button>
        </div>
      ) : null}
      <ChatComposer
        image={
          onSend
            ? { accept: CHAT_IMAGE_CONTENT_TYPES.join(","), hasImage: !!file, onSelect: selectImage }
            : undefined
        }
        value={text}
        onChange={onTextChange}
        onSubmit={() => void send()}
        placeholder={onSend ? `Nhắn cho ${user.displayName}` : "Gửi tin trực tiếp sẽ mở sau"}
        disabled={!onSend || busy}
      />
    </>
  );
}
