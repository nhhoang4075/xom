"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Me, Space } from "@xom/protocol";
import { Button, Card, Dialog, Icon, Menu, TextareaField } from "@xom/ui";
import { ChevronDown, House, ImagePlus, UserRound, X } from "lucide-react";
import { type ChangeEvent, type ClipboardEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { imageFilesFrom } from "#src/lib/clipboard-images.ts";
import { type FeedData, prependPost } from "#src/lib/feed.ts";
import { compressPostPhoto, uploadPostPhoto } from "#src/lib/photo.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./post-composer.module.css";

const PERSONAL = "personal";

export function PostComposer({ me, feedKey, spaces }: { me: Me; feedKey: string[]; spaces: Space[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [target, setTarget] = useState(PERSONAL);
  const [photos, setPhotos] = useState<Awaited<ReturnType<typeof compressPostPhoto>>[]>([]);
  const [processing, setProcessing] = useState(false);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    };
  }, []);

  function removePhoto(index: number) {
    const photo = photos[index];
    if (!photo) return;
    URL.revokeObjectURL(photo.previewUrl);
    urls.current.delete(photo.previewUrl);
    setPhotos((current) => current.filter((_, i) => i !== index));
  }

  function pickPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    return addPhotos(files);
  }

  function pastePhotos(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = imageFilesFrom(event.clipboardData.files);
    if (!files.length) return;
    event.preventDefault();
    void addPhotos(files);
  }

  async function addPhotos(files: File[]) {
    if (processing || create.isPending) return;
    if (photos.length + files.length > 4) {
      toast.error("Mỗi bài đăng tối đa 4 ảnh.");
      return;
    }
    setProcessing(true);
    try {
      for (const file of files) {
        const photo = await compressPostPhoto(file);
        if (!mounted.current) {
          URL.revokeObjectURL(photo.previewUrl);
          return;
        }
        urls.current.add(photo.previewUrl);
        setPhotos((current) => [...current, photo]);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể xử lý ảnh.");
    } finally {
      setProcessing(false);
    }
  }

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
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
      setPhotos([]);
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
  const full = photos.length >= 4 || create.isPending || processing;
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
        onChange={(event) => void pickPhotos(event)}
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
            onPaste={pastePhotos}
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
                    onClick={() => removePhoto(index)}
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
