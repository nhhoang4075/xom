import type { Me } from "@xom/protocol";
import { type ChangeEvent, type SubmitEvent, useRef, useState } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { cropAndCompressAvatar, uploadAvatar } from "#src/lib/photo.ts";

/** Mục Hồ sơ: biểu mẫu ảnh đại diện, tên hiển thị, handle, tiểu sử. */
export function ProfileSection({
  me,
  setMe,
  toast,
  displayName,
  setDisplayName,
  handle,
  setHandle,
  bio,
  setBio,
  saving,
  error,
  onSubmit,
}: {
  me: Me;
  setMe: (v: Me | null) => void;
  toast: (msg: string) => void;
  displayName: string;
  setDisplayName: (v: string) => void;
  handle: string;
  setHandle: (v: string) => void;
  bio: string;
  setBio: (v: string) => void;
  saving: boolean;
  error: string | null;
  onSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<{
    blob: Blob;
    contentType: "image/webp" | "image/jpeg";
    previewUrl: string;
  } | null>(null);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    try {
      const cropped = await cropAndCompressAvatar(file);
      setPendingPhoto(cropped);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Không thể xử lý ảnh đã chọn.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleCancelPreview() {
    if (pendingPhoto) {
      URL.revokeObjectURL(pendingPhoto.previewUrl);
      setPendingPhoto(null);
    }
    setPhotoError(null);
  }

  async function handleSavePhoto() {
    if (!pendingPhoto) return;
    setUploadingPhoto(true);
    setPhotoError(null);
    try {
      const photoKey = await uploadAvatar(pendingPhoto.blob, pendingPhoto.contentType);
      const updated = await api.updateMe({ photoKey });
      setMe(updated);
      toast("Đã cập nhật ảnh đại diện");
      URL.revokeObjectURL(pendingPhoto.previewUrl);
      setPendingPhoto(null);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Tải ảnh lên thất bại.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleRemovePhoto() {
    if (!me.photoKey) return;
    setUploadingPhoto(true);
    setPhotoError(null);
    try {
      const updated = await api.updateMe({ photoKey: null });
      setMe(updated);
      toast("Đã gỡ ảnh đại diện");
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Không gỡ được ảnh đại diện.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  return (
    <div className="stack" style={{ gap: "var(--xom-space-6)" }}>
      {/* Khối Ảnh đại diện: chọn ảnh, cắt vuông, xem trước, tải lên (issue #13 §5) */}
      <section className="stack" style={{ gap: "var(--xom-space-3)" }}>
        <h2
          style={{
            fontSize: "var(--xom-text-lg)",
            color: "var(--xom-color-text)",
            textTransform: "none",
            margin: 0,
          }}
        >
          Ảnh đại diện
        </h2>
        {photoError ? <p className="error">{photoError}</p> : null}

        <div className="row" style={{ gap: "var(--xom-space-4)", alignItems: "center" }}>
          {pendingPhoto ? (
            <span
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                overflow: "hidden",
                display: "inline-flex",
                flexShrink: 0,
                boxShadow: "0 0 0 2px var(--xom-color-primary)",
              }}
            >
              {/* biome-ignore lint/performance/noImgElement: local blob preview */}
              <img
                src={pendingPhoto.previewUrl}
                alt="Xem trước ảnh đại diện"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
            </span>
          ) : (
            <Avatar
              photoKey={me.photoKey}
              displayName={displayName || me.displayName}
              userId={me.userId}
              size={64}
            />
          )}

          <div className="stack" style={{ gap: "var(--xom-space-2)", flex: 1 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={handleFileSelect}
            />

            {pendingPhoto ? (
              <div className="row" style={{ gap: "var(--xom-space-2)" }}>
                <button
                  type="button"
                  className="btn primary"
                  disabled={uploadingPhoto}
                  onClick={handleSavePhoto}
                >
                  {uploadingPhoto ? "Đang tải lên…" : "Lưu ảnh đại diện"}
                </button>
                <button type="button" className="btn" disabled={uploadingPhoto} onClick={handleCancelPreview}>
                  Huỷ
                </button>
              </div>
            ) : (
              <div className="row" style={{ gap: "var(--xom-space-2)" }}>
                <button
                  type="button"
                  className="btn"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {me.photoKey ? "Đổi ảnh" : "Tải ảnh lên"}
                </button>
                {me.photoKey ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={uploadingPhoto}
                    onClick={handleRemovePhoto}
                    style={{ color: "var(--xom-color-danger, #ef4444)" }}
                  >
                    Gỡ ảnh
                  </button>
                ) : null}
              </div>
            )}
            <p
              className="muted"
              style={{
                margin: 0,
                fontSize: "var(--xom-text-xs, 12px)",
              }}
            >
              Hỗ trợ ảnh WebP, JPEG. Tự động cắt vuông 512×512, tối đa 2 MB.
            </p>
          </div>
        </div>
      </section>

      {/* Khối Thông tin hồ sơ */}
      <form onSubmit={onSubmit} className="stack">
        <h2
          style={{
            fontSize: "var(--xom-text-lg)",
            color: "var(--xom-color-text)",
            textTransform: "none",
          }}
        >
          Thông tin hồ sơ
        </h2>
        {error ? <p className="error">{error}</p> : null}

        <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
          <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
            Tên hiển thị
          </span>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            maxLength={50}
          />
        </label>

        <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
          <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
            Tên người dùng (@handle)
          </span>
          <input
            type="text"
            value={handle}
            onChange={(e) => setHandle(e.target.value.toLowerCase())}
            required
            pattern="^[a-z0-9_]{3,30}$"
            title="3-30 ký tự, gồm chữ thường, số và dấu gạch dưới"
          />
        </label>

        <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
          <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
            Giới thiệu (tiểu sử)
          </span>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={3}
            maxLength={280}
            style={{
              width: "100%",
              padding: "var(--xom-space-2) var(--xom-space-3)",
              borderRadius: "var(--xom-radius-sm)",
              border: "1px solid var(--xom-color-border-control)",
              background: "var(--xom-color-surface)",
              color: "var(--xom-color-text)",
              font: "inherit",
            }}
          />
        </label>

        <div className="row" style={{ marginTop: "var(--xom-space-2)" }}>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? "Đang lưu…" : "Lưu hồ sơ"}
          </button>
        </div>
      </form>
    </div>
  );
}
