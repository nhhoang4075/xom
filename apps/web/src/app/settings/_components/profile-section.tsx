import type { SubmitEvent } from "react";

/** Mục Hồ sơ: biểu mẫu tên hiển thị, handle, tiểu sử; trạng thái nằm ở trang để giữ nguyên khi đổi mục. */
export function ProfileSection({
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
  return (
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
  );
}
