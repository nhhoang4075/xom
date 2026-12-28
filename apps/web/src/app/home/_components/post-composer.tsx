"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Me, Space } from "@xom/protocol";
import { Button, Card, Dialog, Icon, Menu, TextareaField } from "@xom/ui";
import { ChevronDown, House, ImagePlus, UserRound, X } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { type FeedData, prependPost } from "#src/lib/feed.ts";
import { uploadPostPhoto } from "#src/lib/photo.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./post-composer.module.css";
import { usePostPhotos } from "./use-post-photos.ts";

const PERSONAL = "personal";

export function PostComposer({ me, feedKey, spaces }: { me: Me; feedKey: string[]; spaces: Space[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [target, setTarget] = useState(PERSONAL);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const added = usePostPhotos();
  const { photos, processing } = added;

  const create = useMutation({
    mutationFn: async (body: { text: string; spaceId?: string }) => {
      const photoKeys = await Promise.all(
        photos.map((photo) => uploadPostPhoto(photo.blob, photo.contentType)),
      );
      return api.createPost({ ...body, photoKeys });
    },
    onSuccess: (post) => {
      queryClient.setQueryData<FeedData>(feedKey, (data) => data && prependPost(data, post));
      setText("");
      added.clear();
      setOpen(false);
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Không đăng được bài"),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body || create.isPending || processing) return;
    create.mutate({ text: body, ...(target === PERSONAL ? {} : { spaceId: target }) });
  }

  const targets = [
    { value: PERSONAL, label: "Trang cá nhân" },
    ...spaces.map((space) => ({ value: space.spaceId, label: space.name })),
  ];
  const full = added.full || create.isPending;
  const addPhoto = (
    <Button
      variant="ghost"
      className={styles.attach}
      size="sm"
      aria-label="Thêm ảnh"
      disabled={full}
      onClick={() => input.current?.click()}
    >
      <Icon icon={ImagePlus} size={20} />
      {processing ? "Đang xử lý…" : "Thêm ảnh"}
    </Button>
  );

  return (
    <Card padding="md">
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => void added.pick(event)}
      />
      <div className={styles.entry}>
        <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={40} />
        <Button shape="pill" className={styles.prompt} onClick={() => setOpen(true)}>
          <span className={styles.promptText}>{text.trim() || "Bạn muốn chia sẻ điều gì?"}</span>
        </Button>
        <Button
          variant="icon"
          aria-label="Đăng ảnh"
          disabled={full}
          onClick={() => {
            setOpen(true);
            input.current?.click();
          }}
        >
          <Icon icon={ImagePlus} size={20} />
        </Button>
      </div>
      <Dialog size="wide" title="Tạo bài đăng" open={open} onOpenChange={setOpen}>
        <form className={styles.composer} onSubmit={submit}>
          <div className={styles.author}>
            <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={40} />
            <strong className={styles.name}>{me.displayName}</strong>
            <Menu
              trigger={
                <Button
                  size="sm"
                  variant="ghost"
                  shape="pill"
                  className={styles.target}
                  aria-label="Đăng vào"
                  disabled={create.isPending}
                >
                  <Icon icon={target === PERSONAL ? UserRound : House} size={16} />
                  <span className={styles.destination}>
                    {targets.find((entry) => entry.value === target)?.label}
                  </span>
                  <Icon icon={ChevronDown} size={16} />
                </Button>
              }
              items={targets.map((entry) => ({
                key: entry.value,
                label: entry.label,
                checked: entry.value === target,
                onSelect: () => setTarget(entry.value),
              }))}
            />
          </div>
          <TextareaField
            className={styles.writing}
            label="Bài đăng"
            hideLabel
            rows={photos.length ? 3 : 5}
            placeholder="Bạn muốn chia sẻ điều gì?"
            maxLength={5000}
            value={text}
            disabled={create.isPending}
            onChange={(event) => setText(event.target.value)}
            onPaste={added.paste}
          />
          {photos.length > 0 ? (
            <div className={styles.previews}>
              {photos.map((photo, index) => (
                <div key={photo.previewUrl} className={styles.photo}>
                  <img src={photo.previewUrl} alt={`Ảnh đã chọn ${index + 1}`} />
                  <Button
                    variant="icon"
                    size="sm"
                    className={styles.remove}
                    aria-label={`Gỡ ảnh ${index + 1}`}
                    disabled={create.isPending || processing}
                    onClick={() => added.remove(index)}
                  >
                    <Icon icon={X} size={16} />
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
          <div className={styles.bar}>
            {addPhoto}
            <Button
              type="submit"
              variant="primary"
              shape="pill"
              className={styles.send}
              aria-label="Đăng"
              disabled={!text.trim() || processing}
              loading={create.isPending}
              loadingLabel="Đang đăng…"
            >
              Đăng
            </Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}
