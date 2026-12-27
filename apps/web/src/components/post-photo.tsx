"use client";

import { Lightbox, Skeleton } from "@xom/ui";
import { useEffect, useState } from "react";
import { fetchPostPhoto } from "#src/lib/photo.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./post-photo.module.css";

export function PostPhoto({ photoKey, alt }: { photoKey: string; alt: string }) {
  const { me } = useAuth();
  const [result, setResult] = useState<{ key: string; viewer: string | null; url: string | null } | null>(
    null,
  );
  const [zoomed, setZoomed] = useState(false);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const viewer = me?.userId ?? null;
  const ready = me !== undefined;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    fetchPostPhoto(photoKey)
      .then((url) => {
        if (!live) return;
        setResult({ key: photoKey, viewer, url });
      })
      .catch(() => {
        if (live) setResult({ key: photoKey, viewer, url: null });
      });
    return () => {
      live = false;
    };
  }, [photoKey, viewer, ready]);
  const current = ready && result?.key === photoKey && result.viewer === viewer ? result : null;
  const url = current?.url ?? null;
  const failed = current !== null && url === null;
  return (
    <div className={styles.frame} aria-busy={!failed && loadedUrl !== url}>
      {failed ? (
        <div className={styles.placeholder} role="status">
          Không tải được ảnh
        </div>
      ) : null}
      {!failed && (url === null || loadedUrl !== url) ? (
        <Skeleton variant="tile" className={styles.pending} />
      ) : null}
      {url ? (
        <>
          <button type="button" className={styles.open} onClick={() => setZoomed(true)}>
            <img className={styles.photo} src={url} alt={alt} onLoad={() => setLoadedUrl(url)} />
          </button>
          <Lightbox src={url} alt={alt} open={zoomed} onOpenChange={setZoomed} />
        </>
      ) : null}
    </div>
  );
}
