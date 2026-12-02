import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";

type SaveSettingChange = (patch: UpdateUserSettingsRequest) => void;

export function DisplaySection({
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
        Hiển thị trên bản đồ
      </h2>

      <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={settings.display.showChatBubbles}
          onChange={(e) =>
            void saveSettingChange({
              display: {
                showChatBubbles: e.target.checked,
              },
            })
          }
        />
        <span>Hiện bong bóng chat trên đầu nhân vật</span>
      </label>

      <label className="row" style={{ gap: "var(--xom-space-3)", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={settings.display.showNamesAtMidZoom}
          onChange={(e) =>
            void saveSettingChange({
              display: {
                showNamesAtMidZoom: e.target.checked,
              },
            })
          }
        />
        <span>Hiện tên nhân vật ở mức zoom vừa</span>
      </label>
    </div>
  );
}
