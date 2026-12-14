"use client";

import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";

export type ChatImageUrl = { url: string | null; failed: boolean };
export type ChatImageSource = {
  fileId?: string | undefined;
  chatMessageId?: string | undefined;
  chatImageId?: string | undefined;
};

export function useChatImageUrl({ fileId, chatMessageId, chatImageId }: ChatImageSource): ChatImageUrl {
  const [state, setState] = useState<ChatImageUrl>({ url: null, failed: false });
  useEffect(() => {
    let active = true;
    setState({ url: null, failed: false });
    const fetchImage = fileId
      ? api.chatImageUrl(fileId)
      : chatMessageId && chatImageId
        ? api.privateChatImageUrl(chatMessageId, chatImageId)
        : null;
    if (!fetchImage) {
      setState({ url: null, failed: true });
      return;
    }
    fetchImage
      .then((image) => {
        if (active) setState({ url: image.url, failed: false });
      })
      .catch(() => {
        if (active) setState({ url: null, failed: true });
      });
    return () => {
      active = false;
    };
  }, [fileId, chatMessageId, chatImageId]);
  return state;
}
