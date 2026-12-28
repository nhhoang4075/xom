"use client";

import { type ChangeEvent, type ClipboardEvent, useEffect, useRef, useState } from "react";
import { imageFilesFrom } from "#src/lib/clipboard-images.ts";
import { compressPostPhoto } from "#src/lib/photo.ts";
import { useToast } from "#src/providers/toast.tsx";

export type PickedPhoto = Awaited<ReturnType<typeof compressPostPhoto>>;

const MAX_POST_PHOTOS = 4;

export function usePostPhotos(kept = 0) {
  const { toast } = useToast();
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [processing, setProcessing] = useState(false);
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

  async function add(files: Blob[]) {
    if (processing) return;
    if (kept + photos.length + files.length > MAX_POST_PHOTOS) {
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

  return {
    photos,
    processing,
    add,
    full: kept + photos.length >= MAX_POST_PHOTOS || processing,
    pick(event: ChangeEvent<HTMLInputElement>) {
      const files = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = "";
      return add(files);
    },
    paste(event: ClipboardEvent<HTMLTextAreaElement>) {
      const files = imageFilesFrom(event.clipboardData.files);
      if (!files.length) return;
      event.preventDefault();
      void add(files);
    },
    remove(index: number) {
      const photo = photos[index];
      if (!photo) return;
      URL.revokeObjectURL(photo.previewUrl);
      urls.current.delete(photo.previewUrl);
      setPhotos((current) => current.filter((_, i) => i !== index));
    },
    clear() {
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
      setPhotos([]);
    },
  };
}
