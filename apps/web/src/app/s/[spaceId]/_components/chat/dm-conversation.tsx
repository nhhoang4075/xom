"use client";

import { CHAT_IMAGE_CONTENT_TYPES, MAX_FILE_BYTES, type UserSummary } from "@xom/protocol";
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
  onSend?: ((chatImageIds?: readonly string[]) => void) | undefined;
  onBack: () => void;
  onDelete: (id: string) => void;
  loadOlder?: (() => void) | undefined;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const uploading = useRef(false);
  const uploaded = useRef(new Map<File, string>());
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!files.length) {
      setPreviews([]);
      return;
    }
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () =>
      urls.forEach((url) => {
        URL.revokeObjectURL(url);
      });
  }, [files]);

  function selectImages(candidates: readonly File[]) {
    if (uploading.current) return;
    if (candidates.some((candidate) => !isPrivateChatImageFile(candidate))) {
      setImageError("Chọn PNG, JPEG, WebP hoặc GIF không quá 25 MB.");
      return;
    }
    const next = [...files];
    for (const candidate of candidates) {
      if (!next.includes(candidate)) next.push(candidate);
    }
    if (next.length > 5 || next.some((file) => file.size > MAX_FILE_BYTES)) {
      setImageError("Mỗi tin nhắn chỉ được gửi tối đa 5 ảnh.");
      return;
    }
    setImageError("");
    setFiles(next);
  }

  async function send() {
    if (!onSend || uploading.current) return;
    if (!files.length) {
      onSend();
      return;
    }
    uploading.current = true;
    setBusy(true);
    setImageError("");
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
        setFiles([]);
      }
    } catch (error) {
      if (live.current) setImageError(error instanceof Error ? error.message : "Không tải được ảnh.");
    } finally {
      uploading.current = false;
      if (live.current) setBusy(false);
    }
  }

  const imagePreviews = files.flatMap((file, index) => {
    const url = previews[index];
    if (!url) return [];
    return [
      {
        url,
        uploading: busy,
        onRemove: () => {
          uploaded.current.delete(file);
          setFiles((current) => current.filter((item) => item !== file));
        },
      },
    ];
  });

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
      <ChatComposer
        image={
          onSend
            ? {
                accept: CHAT_IMAGE_CONTENT_TYPES.join(","),
                hasImages: files.length > 0,
                onSelect: selectImages,
                previews: imagePreviews,
              }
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
