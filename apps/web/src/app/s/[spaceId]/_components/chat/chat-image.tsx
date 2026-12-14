"use client";

import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import styles from "./chat-message-list.module.css";

export function ChatImage({ fileId, chatMessageId }: { fileId?: string; chatMessageId?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const fetchImage = fileId
      ? api.chatImageUrl(fileId)
      : chatMessageId
        ? api.privateChatImageUrl(chatMessageId)
        : null;
    fetchImage
      ?.then((image) => {
        if (active) setUrl(image.url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [fileId, chatMessageId]);

  if (failed) return <span>Không tải được ảnh</span>;
  if (!url) return <span>Đang tải ảnh…</span>;
  return (
    <img
      className={styles.chatImage}
      src={url}
      alt="Ảnh trong tin nhắn"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
