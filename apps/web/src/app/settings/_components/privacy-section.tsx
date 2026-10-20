import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";

/** Lưu một thay đổi cài đặt theo kiểu optimistic (spec/10-ui.md §6.3). */
type SaveSettingChange = (patch: UpdateUserSettingsRequest) => void;

/** Mục Riêng tư: ai nhắn tin riêng, ai thấy trạng thái trực tuyến, hiện "Đang tập trung". */
export function PrivacySection({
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
        Riêng tư & Trạng thái
      </h2>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Ai có thể nhắn tin riêng cho bạn?
        </span>
        <select
          value={settings.privacy.dmFrom}
          onChange={(e) =>
            void saveSettingChange({
              privacy: {
                ...settings.privacy,
                dmFrom: e.target.value as UserSettings["privacy"]["dmFrom"],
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
          <option value="everyone">Mọi người</option>
          <option value="shared_spaces">Người chung xóm</option>
          <option value="following">Người tôi theo dõi</option>
          <option value="nobody">Không ai</option>
        </select>
      </label>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Ai thấy bạn đang trực tuyến?
        </span>
        <select
          value={settings.privacy.presenceVisibleTo}
          onChange={(e) =>
            void saveSettingChange({
              privacy: {
                ...settings.privacy,
                presenceVisibleTo: e.target.value as UserSettings["privacy"]["presenceVisibleTo"],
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
          <option value="everyone">Mọi người</option>
          <option value="shared_spaces">Người chung xóm</option>
          <option value="nobody">Không ai</option>
        </select>
      </label>

      <label
        className="row"
        style={{ gap: "var(--xom-space-3)", cursor: "pointer", marginTop: "var(--xom-space-2)" }}
      >
        <input
          type="checkbox"
          checked={settings.privacy.showFocusing}
          onChange={(e) =>
            void saveSettingChange({
              privacy: {
                ...settings.privacy,
                showFocusing: e.target.checked,
              },
            })
          }
        />
        <span>Hiện trạng thái &quot;Đang tập trung&quot; khi bắt đầu phiên</span>
      </label>
    </div>
  );
}
