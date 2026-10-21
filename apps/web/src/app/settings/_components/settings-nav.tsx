export type SettingsTab = "profile" | "appearance" | "privacy" | "focus" | "display" | "spaces";

/** Cột trái của trang cài đặt (S18): ba tầng Tài khoản (chọn mục), Xóm và Thiết bị này (Sắp có). */
export function SettingsNav({
  activeTab,
  onSelect,
}: {
  activeTab: SettingsTab;
  onSelect: (tab: SettingsTab) => void;
}) {
  return (
    <aside className="card stack" style={{ padding: "var(--xom-space-4)" }}>
      <div className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <h2>Tài khoản</h2>
        <button
          type="button"
          className={`btn ${activeTab === "profile" ? "primary" : ""}`}
          style={{ justifyContent: "flex-start", width: "100%" }}
          onClick={() => onSelect("profile")}
        >
          Hồ sơ
        </button>
        <button
          type="button"
          className={`btn ${activeTab === "appearance" ? "primary" : ""}`}
          style={{ justifyContent: "flex-start", width: "100%" }}
          onClick={() => onSelect("appearance")}
        >
          Giao diện
        </button>
        <button
          type="button"
          className={`btn ${activeTab === "privacy" ? "primary" : ""}`}
          style={{ justifyContent: "flex-start", width: "100%" }}
          onClick={() => onSelect("privacy")}
        >
          Riêng tư
        </button>
        <button
          type="button"
          className={`btn ${activeTab === "focus" ? "primary" : ""}`}
          style={{ justifyContent: "flex-start", width: "100%" }}
          onClick={() => onSelect("focus")}
        >
          Tập trung
        </button>
        <button
          type="button"
          className={`btn ${activeTab === "display" ? "primary" : ""}`}
          style={{ justifyContent: "flex-start", width: "100%" }}
          onClick={() => onSelect("display")}
        >
          Hiển thị
        </button>
      </div>

      <div className="divider" style={{ margin: "var(--xom-space-2) 0" }} />

      <div className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <h2>Xóm</h2>
        <button
          type="button"
          className={`btn ${activeTab === "spaces" ? "primary" : ""}`}
          style={{ justifyContent: "flex-start", width: "100%" }}
          onClick={() => onSelect("spaces")}
        >
          Xóm
        </button>
      </div>

      <div className="divider" style={{ margin: "var(--xom-space-2) 0" }} />

      <div className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <h2>Thiết bị này</h2>
        <div className="muted" style={{ fontSize: "var(--xom-text-sm)", padding: "0 var(--xom-space-2)" }}>
          Cài đặt thiết bị (Sắp có)
        </div>
      </div>
    </aside>
  );
}
