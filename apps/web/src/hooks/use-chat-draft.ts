"use client";

import { useEffect, useState } from "react";
import { isPrivateChatImageFile } from "#src/lib/chat/private-image-upload.ts";

type Draft = {
  text: string;
  mentions: ReadonlyMap<string, string>;
  files: readonly File[];
  error: string | null;
};

const empty: Draft = { text: "", mentions: new Map(), files: [], error: null };

export function useChatDraft(scope: string) {
  const [drafts, setDrafts] = useState(() => new Map<string, Draft>());
  const draft = drafts.get(scope) ?? empty;
  const { files } = draft;
  const [previews, setPreviews] = useState<{ files: readonly File[]; urls: string[] } | null>(null);

  useEffect(() => {
    if (!files.length) {
      setPreviews(null);
      return;
    }
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews({ files, urls });
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [files]);

  function update(changes: Partial<Draft>) {
    setDrafts((current) => {
      const next = new Map(current);
      const value = { ...(current.get(scope) ?? empty), ...changes };
      if (value.text || value.files.length || value.error) next.set(scope, value);
      else next.delete(scope);
      return next;
    });
  }

  function setText(text: string, mentions = draft.mentions) {
    update({ text, mentions: text ? mentions : empty.mentions });
  }

  function selectImages(candidates: readonly File[]) {
    if (candidates.some((file) => !isPrivateChatImageFile(file))) {
      update({ error: "Chọn ảnh PNG, JPEG, WebP hoặc GIF không quá 25 MB." });
      return;
    }
    const next = [...new Set([...files, ...candidates])];
    if (next.length > 5) {
      update({ error: "Mỗi tin nhắn chỉ được gửi tối đa 5 ảnh." });
      return;
    }
    update({ files: next, error: null });
  }

  return {
    ...draft,
    previews: previews?.files === files ? previews.urls : [],
    setText,
    selectImages,
    removeImage: (file: File) => update({ files: files.filter((item) => item !== file), error: null }),
    setError: (error: string | null) => update({ error }),
    clear: () => update(empty),
  };
}

export type ChatDraft = ReturnType<typeof useChatDraft>;
