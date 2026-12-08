import type { UserSettings } from "@xom/protocol";
import { SegmentedControl, Switch } from "@xom/ui";
import type { SaveSettingChange } from "#src/hooks/use-account-settings.ts";
import { SettingRow } from "./setting-row.tsx";

export function DisplaySection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  return (
    <>
      <SettingRow title="Bong bóng chat" hint="Hiện tin nhắn trên đầu nhân vật trong xóm." control="switch">
        <Switch
          label="Bong bóng chat"
          hideLabel
          checked={settings.display.showChatBubbles}
          onCheckedChange={(showChatBubbles) => saveSettingChange({ display: { showChatBubbles } })}
        />
      </SettingRow>
      <SettingRow
        title="Tên trên bản đồ"
        hint="Tên trên đầu nhân vật khi ở mức thu phóng vừa."
        control="segmented"
      >
        <SegmentedControl
          label="Tên trên bản đồ"
          value={settings.display.showNamesAtMidZoom ? "show" : "hide"}
          onValueChange={(value) => saveSettingChange({ display: { showNamesAtMidZoom: value === "show" } })}
          options={[
            { value: "show", label: "Hiển thị" },
            { value: "hide", label: "Không hiện" },
          ]}
        />
      </SettingRow>
    </>
  );
}
