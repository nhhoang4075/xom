import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";

/** Lưu một thay đổi cài đặt theo kiểu optimistic (spec/10-ui.md §6.3). */
type SaveSettingChange = (patch: UpdateUserSettingsRequest) => void;

/** Mục Tập trung: nhịp mặc định, trả lời hỏi thăm qua thông báo đẩy, mở mic giờ nghỉ. */
export function FocusSection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  return (
    <div className="stack">
      <h2
        style={{
          fontSize: "var(--xom-text-lg)",
          color: "var(--xom-color-text)",
          textTransform: "none",
        }}
      >
        Phiên tập trung
      </h2>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Nhịp tập trung mặc định
        </span>
        <select
          value={settings.focus.defaultRhythm}
          onChange={(e) =>
            void saveSettingChange({
              focus: {
                ...settings.focus,
                defaultRhythm: e.target.value as UserSettings["focus"]["defaultRhythm"],
              },
            })
          }
          style={{
            padding: "var(--xom-space-2) var(--xom-space-3)",
            borderRadius: "var(--xom-radius-sm)",
            border: "1px solid var(--xom-color-border-control)",
            background: "var(--xom-color-surface)",
            color: "var(--xom-color-text)",
          }}
        >
          <option value="free">Tự do</option>
          <option value="25_5">25/5 (Pomodoro)</option>
          <option value="50_10">50/10</option>
        </select>
      </label>

      <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={settings.focus.checkViaPush}
          onChange={(e) =>
            void saveSettingChange({
              focus: {
                ...settings.focus,
                checkViaPush: e.target.checked,
              },
            })
          }
        />
        <span>Cho phép trả lời hỏi thăm tập trung từ thông báo đẩy</span>
      </label>

      <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={settings.focus.unmuteOnBreak}
          onChange={(e) =>
            void saveSettingChange({
              focus: {
                ...settings.focus,
                unmuteOnBreak: e.target.checked,
              },
            })
          }
        />
        <span>Tự động mở mic trong giờ nghỉ của nhịp chung</span>
      </label>
    </div>
  );
}
