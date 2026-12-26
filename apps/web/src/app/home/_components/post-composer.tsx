"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Me, Space } from "@xom/protocol";
import { Button, Card, Icon, Select, TextareaField } from "@xom/ui";
import { ImagePlus } from "lucide-react";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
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

  async function pickPhotos(event: ChangeEvent<HTMLInputElement>) {
    if (processing || create.isPending) return;
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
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
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Không đăng được bài"),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body || create.isPending || processing) return;
    create.mutate({ text: body, ...(target === PERSONAL ? {} : { spaceId: target }) });
  }

  return (
    <Card padding="md">
      <form className={styles.composer} onSubmit={submit}>
        <div className={styles.entry}>
          <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={32} />
          <TextareaField
            className={styles.input}
            label="Bài đăng"
            hideLabel
            placeholder="Bạn muốn chia sẻ gì với nhóm"
            maxLength={5000}
            value={text}
            disabled={create.isPending}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        {photos.length > 0 ? (
          <div className={styles.photos}>
            {photos.map((photo, index) => (
              <div key={photo.previewUrl}>
                <img src={photo.previewUrl} alt={`Ảnh đã chọn ${index + 1}`} />
                <Button
                  size="sm"
                  disabled={create.isPending || processing}
                  onClick={() => removePhoto(index)}
                >
                  Gỡ ảnh
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        <div className={styles.bar}>
          <Select
            className={styles.target}
            label="Đăng vào"
            hideLabel
            value={target}
            onValueChange={setTarget}
            options={[
              { value: PERSONAL, label: "Trang cá nhân" },
              ...spaces.map((space) => ({ value: space.spaceId, label: space.name })),
            ]}
          />
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => void pickPhotos(event)}
          />
          <Button
            variant="icon"
            aria-label="Thêm ảnh"
            className={styles.upload}
            disabled={photos.length >= 4 || create.isPending || processing}
            onClick={() => input.current?.click()}
          >
            <Icon icon={ImagePlus} size={16} />
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={create.isPending}
            disabled={!text.trim() || processing}
          >
            {create.isPending ? "Đang lưu…" : "Đăng"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
