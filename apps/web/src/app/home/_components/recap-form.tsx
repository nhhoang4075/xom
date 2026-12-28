"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { recapDuration } from "@xom/core/rules/recap";
import type { Me, RecapDraft } from "@xom/protocol";
import { Button, Icon, TextareaField } from "@xom/ui";
import { FileText, ImagePlus, NotebookPen, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { useFileActions } from "#src/hooks/use-file-actions.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { type FeedData, prependPost } from "#src/lib/feed.ts";
import { uploadPostPhoto } from "#src/lib/photo.ts";
import { joinNames, recapDraftKey, recapDraftsKey } from "#src/lib/recap.ts";
import { useToast } from "#src/providers/toast.tsx";
import composer from "./post-composer.module.css";
import styles from "./recap-dialog.module.css";
import { usePostPhotos } from "./use-post-photos.ts";

async function drawBoard(spaceId: string, boardPageId: string): Promise<Blob | null> {
  try {
    const { drawBoardPicture } = await import("#src/lib/collab/board-picture.ts");
    return await drawBoardPicture(spaceId, boardPageId);
  } catch {
    return null;
  }
}

function useBoardPictures({ spaceId, boardPageIds }: RecapDraft, add: (pictures: Blob[]) => Promise<void>) {
  const [drawing, setDrawing] = useState(boardPageIds.length > 0);
  const addRef = useRef(add);
  addRef.current = add;
  const pageIds = boardPageIds.join(",");
  useEffect(() => {
    if (!pageIds) return;
    let live = true;
    void Promise.all(pageIds.split(",").map((id) => drawBoard(spaceId, id))).then(async (drawn) => {
      if (!live) return;
      await addRef.current(drawn.filter((picture) => picture !== null));
      if (live) setDrawing(false);
    });
    return () => {
      live = false;
    };
  }, [spaceId, pageIds]);
  return drawing;
}

export function RecapForm({ draft, me, onPosted }: { draft: RecapDraft; me: Me; onPosted: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [text, setText] = useState(draft.suggestedText);
  const input = useRef<HTMLInputElement>(null);
  const added = usePostPhotos();
  const drawing = useBoardPictures(draft, added.add);
  const documents = useFileActions();
  const refreshDrafts = () => {
    void queryClient.invalidateQueries({ queryKey: recapDraftsKey(me.userId) });
    void queryClient.invalidateQueries({ queryKey: recapDraftKey(me.userId, draft.source) });
  };
  const create = useMutation({
    mutationFn: async (body: string) => {
      const photoKeys = await Promise.all(
        added.photos.map((photo) => uploadPostPhoto(photo.blob, photo.contentType)),
      );
      return api.createPost({ text: body, photoKeys, spaceId: draft.spaceId, recapSource: draft.source });
    },
    onSuccess: (post) => {
      queryClient.setQueryData<FeedData>(["feed", me.userId], (data) => data && prependPost(data, post));
      refreshDrafts();
      toast.success("Đã đăng lên bảng tin");
      onPosted();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) refreshDrafts();
      toast.error(error instanceof ApiError ? error.message : "Không đăng được bài");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body || create.isPending || added.processing) return;
    create.mutate(body);
  }

  const others = draft.participants
    .filter(({ userId }) => userId !== me.userId)
    .map(({ displayName }) => displayName);
  const facts = [
    recapDuration(Date.parse(draft.startedAt), Date.parse(draft.endedAt)),
    ...(draft.zoneName ? [draft.zoneName] : []),
  ];

  return (
    <form className={styles.body} onSubmit={submit}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => void added.pick(event)}
      />
      <div className={styles.head}>
        <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={40} />
        <div className={styles.who}>
          <span>
            <strong>{me.displayName}</strong>
            {others.length > 0 ? ` cùng với ${joinNames(others)}` : null}
          </span>
          <span className={styles.hint}>
            {draft.title} · {facts.join(" · ")}
          </span>
        </div>
      </div>
      {draft.noteId || draft.files.length > 0 ? (
        <div className={styles.links}>
          {draft.noteId ? (
            <Link
              className={styles.link}
              href={`/s/${encodeURIComponent(draft.spaceId)}?note=${encodeURIComponent(draft.noteId)}`}
              target="_blank"
            >
              <Icon icon={NotebookPen} size={16} />
              {draft.noteId === draft.source.id ? "Mở biên bản" : "Mở ghi chú"}
            </Link>
          ) : null}
          {draft.files.map((file) => (
            <button
              key={file.fileId}
              type="button"
              className={styles.link}
              disabled={documents.isPending(file.fileId)}
              onClick={() => void documents.download(file)}
            >
              <Icon icon={FileText} size={16} />
              <span className={styles.fileName}>{file.name}</span>
            </button>
          ))}
        </div>
      ) : null}
      <TextareaField
        label="Nội dung bài"
        hideLabel
        rows={5}
        maxLength={5000}
        value={text}
        disabled={create.isPending}
        onChange={(event) => setText(event.target.value)}
        onPaste={added.paste}
      />
      {added.photos.length > 0 ? (
        <div className={composer.previews}>
          {added.photos.map((photo, index) => (
            <div key={photo.previewUrl} className={composer.photo}>
              <img src={photo.previewUrl} alt={`Ảnh đã chọn ${index + 1}`} />
              <Button
                variant="icon"
                size="sm"
                className={composer.remove}
                aria-label={`Gỡ ảnh ${index + 1}`}
                disabled={create.isPending || added.processing}
                onClick={() => added.remove(index)}
              >
                <Icon icon={X} size={16} />
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {drawing ? <p className={styles.hint}>Đang lấy ảnh bảng trắng…</p> : null}
      <p className={styles.hint}>Chỉ người có mặt thấy bản nháp này. Bài chỉ lên bảng tin khi bạn đăng.</p>
      <div className={composer.bar}>
        <Button
          variant="ghost"
          size="sm"
          className={composer.attach}
          disabled={added.full || drawing || create.isPending}
          onClick={() => input.current?.click()}
        >
          <Icon icon={ImagePlus} size={20} />
          {added.processing ? "Đang xử lý…" : "Thêm ảnh"}
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!text.trim() || added.processing}
          loading={create.isPending}
          loadingLabel="Đang đăng…"
        >
          Đăng lên bảng tin
        </Button>
      </div>
    </form>
  );
}
