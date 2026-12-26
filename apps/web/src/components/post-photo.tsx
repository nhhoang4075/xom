"use client";

import { useEffect, useState } from "react";
import { fetchPostPhoto } from "#src/lib/photo.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./post-photo.module.css";

export function PostPhoto({ photoKey, alt }: { photoKey: string; alt: string }) {
  const { me } = useAuth();
  const [result, setResult] = useState<{ key: string; viewer: string | null; url: string | null } | null>(
    null,
  );
  const viewer = me?.userId ?? null;
  const ready = me !== undefined;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let url: string | null = null;
    fetchPostPhoto(photoKey, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setResult({ key: photoKey, viewer, url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key: photoKey, viewer, url: null });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoKey, viewer, ready]);
  const current = ready && result?.key === photoKey && result.viewer === viewer ? result : null;
  return current?.url ? (
    <img className={styles.photo} src={current.url} alt={alt} />
  ) : (
    <div className={styles.placeholder} role="status">
      {current ? "Không tải được ảnh" : "Đang tải ảnh…"}
    </div>
  );
}
