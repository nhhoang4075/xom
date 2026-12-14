"use client";

import { Button } from "@xom/ui";
import { type ChangeEvent, type ReactNode, useRef, useState } from "react";
import { FormError, Hint } from "#src/components/form-message.tsx";
import { cropAndCompressAvatar } from "#src/lib/photo.ts";
import styles from "./photo-editor.module.css";

export interface PendingPhoto {
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  previewUrl: string;
}

export function PhotoEditor({
  inputLabel,
  hasPhoto,
  current,
  preview,
  onSave,
  onRemove,
}: {
  inputLabel: string;
  hasPhoto: boolean;
  current: ReactNode;
  preview: (previewUrl: string) => ReactNode;
  onSave: (photo: PendingPhoto) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPhoto | null>(null);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      setPending(await cropAndCompressAvatar(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xử lý ảnh đã chọn.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleCancel() {
    if (pending) URL.revokeObjectURL(pending.previewUrl);
    setPending(null);
    setError(null);
  }

  async function run(action: () => Promise<void>, failure: string, done?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      done?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.editor}>
      {error ? <FormError>{error}</FormError> : null}
      <div className={styles.row}>
        {pending ? preview(pending.previewUrl) : current}
        <div className={styles.actions}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className={styles.file}
            aria-label={inputLabel}
            tabIndex={-1}
            onChange={handleFileSelect}
          />
          {pending ? (
            <div className={styles.buttons}>
              <Button
                variant="primary"
                loading={busy}
                onClick={() =>
                  void run(
                    () => onSave(pending),
                    "Tải ảnh lên thất bại.",
                    () => {
                      URL.revokeObjectURL(pending.previewUrl);
                      setPending(null);
                    },
                  )
                }
              >
                Lưu ảnh
              </Button>
              <Button disabled={busy} onClick={handleCancel}>
                Huỷ
              </Button>
            </div>
          ) : (
            <div className={styles.buttons}>
              <Button disabled={busy} onClick={() => fileInputRef.current?.click()}>
                {hasPhoto ? "Đổi ảnh" : "Tải ảnh lên"}
              </Button>
              {hasPhoto ? (
                <Button disabled={busy} onClick={() => void run(onRemove, "Không gỡ được ảnh.")}>
                  Gỡ ảnh
                </Button>
              ) : null}
            </div>
          )}
          <Hint>Hỗ trợ ảnh WebP, JPEG. Tự động cắt vuông 512×512, tối đa 2 MB.</Hint>
        </div>
      </div>
    </div>
  );
}
