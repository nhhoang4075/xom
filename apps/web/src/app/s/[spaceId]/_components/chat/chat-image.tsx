"use client";

import { Lightbox } from "@xom/ui";
import { useState } from "react";
import { useChatImageUrl } from "#src/hooks/use-chat-image-url.ts";
import styles from "./chat-message-list.module.css";

export function ChatImage({
  fileId,
  chatMessageId,
  chatImageId,
}: {
  fileId?: string;
  chatMessageId?: string;
  chatImageId?: string;
}) {
  const { url, failed: loadFailed } = useChatImageUrl({ fileId, chatMessageId, chatImageId });
  const [imageFailed, setFailed] = useState(false);
  const failed = loadFailed || imageFailed;
  const [open, setOpen] = useState(false);
  if (failed) return <span>Không tải được ảnh</span>;
  if (!url) return <span>Đang tải ảnh…</span>;
  return (
    <>
      <button
        type="button"
        className={styles.chatImageButton}
        aria-label="Xem ảnh lớn"
        onClick={() => setOpen(true)}
      >
        <img
          className={styles.chatImage}
          src={url}
          alt="Ảnh trong tin nhắn"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      </button>
      <Lightbox src={url} alt="Ảnh trong tin nhắn" open={open} onOpenChange={setOpen} />
    </>
  );
}
