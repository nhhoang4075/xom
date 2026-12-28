"use client";

import { useMutation } from "@tanstack/react-query";
import type { Post } from "@xom/protocol";
import { Button, Icon, TextareaField } from "@xom/ui";
import { ImagePlus, X } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { PostPhoto } from "#src/components/post-photo.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { uploadPostPhoto } from "#src/lib/photo.ts";
import { useToast } from "#src/providers/toast.tsx";
import composer from "./post-composer.module.css";
import styles from "./post-edit-form.module.css";
import { usePostPhotos } from "./use-post-photos.ts";

export function PostEditForm({
  post,
  onSaved,
  onCancel,
}: {
  post: Post;
  onSaved: (post: Post) => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const [text, setText] = useState(post.text);
  const [kept, setKept] = useState(post.photoKeys);
  const input = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: async () => {
      const uploaded = await Promise.all(
        added.photos.map((photo) => uploadPostPhoto(photo.blob, photo.contentType)),
      );
      return api.updatePost(post.postId, { text: text.trim(), photoKeys: [...kept, ...uploaded] });
    },
    onSuccess: onSaved,
    onError: () => toast.error("Không sửa được bài"),
  });
  const added = usePostPhotos(kept.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || added.processing || save.isPending) return;
    save.mutate();
  }

  const removeButton = (label: string, onClick: () => void) => (
    <Button
      variant="icon"
      size="sm"
      className={composer.remove}
      aria-label={label}
      disabled={save.isPending || added.processing}
      onClick={onClick}
    >
      <Icon icon={X} size={16} />
    </Button>
  );

  return (
    <form className={styles.edit} onSubmit={submit}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => void added.pick(event)}
      />
      <TextareaField
        label="Sửa bài đăng"
        hideLabel
        maxLength={5000}
        value={text}
        disabled={save.isPending}
        onChange={(event) => setText(event.target.value)}
        onPaste={added.paste}
      />
      {kept.length + added.photos.length > 0 ? (
        <div className={composer.previews}>
          {kept.map((photoKey, index) => (
            <div key={photoKey} className={composer.photo}>
              <PostPhoto photoKey={photoKey} alt={`Ảnh bài đăng ${index + 1}`} />
              {removeButton(`Gỡ ảnh ${index + 1}`, () =>
                setKept((current) => current.filter((key) => key !== photoKey)),
              )}
            </div>
          ))}
          {added.photos.map((photo, index) => (
            <div key={photo.previewUrl} className={composer.photo}>
              <img src={photo.previewUrl} alt={`Ảnh mới ${index + 1}`} />
              {removeButton(`Gỡ ảnh mới ${index + 1}`, () => added.remove(index))}
            </div>
          ))}
        </div>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="ghost"
          size="sm"
          className={styles.attach}
          disabled={added.full || save.isPending}
          onClick={() => input.current?.click()}
        >
          <Icon icon={ImagePlus} size={16} />
          {added.processing ? "Đang xử lý…" : "Thêm ảnh"}
        </Button>
        <Button variant="ghost" disabled={save.isPending} onClick={onCancel}>
          Huỷ
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={save.isPending}
          disabled={!text.trim() || added.processing}
        >
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
      </div>
    </form>
  );
}
