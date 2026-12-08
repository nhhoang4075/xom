"use client";

import { Button, ProfilePhoto } from "@xom/ui";
import { type ChangeEvent, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { FormError, Hint } from "#src/components/form-message.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { cropAndCompressAvatar, uploadAvatar } from "#src/lib/photo.ts";
import { useAuth } from "#src/providers/auth.tsx";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./avatar-editor.module.css";

interface PendingPhoto {
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  previewUrl: string;
}

export function AvatarEditor() {
  const { me, setMe } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPhoto | null>(null);

  if (!me) return null;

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

  async function handleSave() {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      const photoKey = await uploadAvatar(pending.blob, pending.contentType);
      setMe(await api.updateMe({ photoKey }));
      toast.success("Đã cập nhật ảnh đại diện");
      URL.revokeObjectURL(pending.previewUrl);
      setPending(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải ảnh lên thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setError(null);
    try {
      setMe(await api.updateMe({ photoKey: null }));
      toast.success("Đã gỡ ảnh đại diện");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không gỡ được ảnh đại diện.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.editor}>
      {error ? <FormError>{error}</FormError> : null}
      <div className={styles.row}>
        {pending ? (
          <ProfilePhoto userId={me.userId} name="Xem trước ảnh đại diện" src={pending.previewUrl} size={64} />
        ) : (
          <Avatar photoKey={me.photoKey} displayName={me.displayName} userId={me.userId} size={64} />
        )}
        <div className={styles.actions}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className={styles.file}
            aria-label="Chọn ảnh đại diện"
            tabIndex={-1}
            onChange={handleFileSelect}
          />
          {pending ? (
            <div className={styles.buttons}>
              <Button variant="primary" loading={busy} onClick={handleSave}>
                Lưu ảnh đại diện
              </Button>
              <Button disabled={busy} onClick={handleCancel}>
                Huỷ
              </Button>
            </div>
          ) : (
            <div className={styles.buttons}>
              <Button disabled={busy} onClick={() => fileInputRef.current?.click()}>
                {me.photoKey ? "Đổi ảnh" : "Tải ảnh lên"}
              </Button>
              {me.photoKey ? (
                <Button disabled={busy} onClick={handleRemove}>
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
