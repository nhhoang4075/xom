"use client";

import { Button, Icon } from "@xom/ui";
import { Upload } from "lucide-react";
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
  portrait,
  onLockedChange,
}: {
  inputLabel: string;
  hasPhoto: boolean;
  current: ReactNode;
  preview: (previewUrl: string) => ReactNode;
  onSave: (photo: PendingPhoto) => Promise<void>;
  onRemove: () => Promise<void>;
  portrait?: { thumbnail: ReactNode; save: () => Promise<void> };
  onLockedChange?: (locked: boolean) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPhoto | null>(null);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setBusy(true);
    onLockedChange?.(true);
    try {
      setPending(await cropAndCompressAvatar(file));
    } catch (err) {
      onLockedChange?.(false);
      setError(err instanceof Error ? err.message : "Không thể xử lý ảnh đã chọn.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleCancel() {
    if (pending) URL.revokeObjectURL(pending.previewUrl);
    setPending(null);
    onLockedChange?.(false);
    setError(null);
  }

  async function run(action: () => Promise<void>, failure: string, done?: () => void) {
    setBusy(true);
    setError(null);
    try {
      onLockedChange?.(true);
      await action();
      done?.();
      onLockedChange?.(false);
    } catch (err) {
      onLockedChange?.(!!pending);
      setError(err instanceof Error ? err.message : failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.editor} data-centered={!!portrait}>
      {error ? <FormError>{error}</FormError> : null}
      <div className={styles.row}>
        <div className={styles.face}>{pending ? preview(pending.previewUrl) : current}</div>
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
              {portrait && (
                <Button
                  variant={hasPhoto ? "secondary" : "accent"}
                  disabled={busy}
                  onClick={() => void run(portrait.save, "Không dùng được chân dung nhân vật.")}
                >
                  {hasPhoto && portrait.thumbnail}
                  Dùng nhân vật
                </Button>
              )}
              <Button disabled={busy} onClick={() => fileInputRef.current?.click()}>
                {portrait && <Icon icon={Upload} size={16} />}
                {hasPhoto ? "Đổi ảnh" : "Tải ảnh lên"}
              </Button>
              {hasPhoto ? (
                <Button
                  variant={portrait ? "ghost" : "secondary"}
                  disabled={busy}
                  onClick={() => void run(onRemove, "Không gỡ được ảnh.")}
                >
                  Gỡ ảnh
                </Button>
              ) : null}
            </div>
          )}
          <Hint>
            {portrait
              ? "WebP, JPEG · Tối đa 2 MB"
              : "Hỗ trợ ảnh WebP, JPEG. Tự động cắt vuông 512×512, tối đa 2 MB."}
          </Hint>
        </div>
      </div>
    </div>
  );
}
