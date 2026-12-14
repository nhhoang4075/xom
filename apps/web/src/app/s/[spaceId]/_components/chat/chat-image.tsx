"use client";

import { Lightbox, Skeleton } from "@xom/ui";
import { useState } from "react";
import { useChatImageUrl } from "#src/hooks/use-chat-image-url.ts";
import styles from "./chat-message-list.module.css";

export function ChatImage({
  fileId,
  chatMessageId,
  chatImageId,
  single = false,
}: {
  fileId?: string;
  chatMessageId?: string;
  chatImageId?: string;
  single?: boolean;
}) {
  const { url, failed: loadFailed } = useChatImageUrl({ fileId, chatMessageId, chatImageId });
  const [imageFailed, setFailed] = useState(false);
  const failed = loadFailed || imageFailed;
  const [open, setOpen] = useState(false);
  if (failed) return <span className={styles.imageFailed}>Không tải được ảnh</span>;
  if (!url) return <ChatImageSkeleton single={single} />;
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

export function ChatImageSkeleton({ single = false }: { single?: boolean }) {
  return <Skeleton variant="tile" className={single ? styles.imageSkeletonSingle : styles.imageSkeleton} />;
}
