import type { UserSettings } from "@xom/protocol";
import { Switch } from "@xom/ui";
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
        hint="Hiện tên trên đầu nhân vật khi ở mức thu phóng vừa."
        control="switch"
      >
        <Switch
          label="Tên trên bản đồ"
          hideLabel
          checked={settings.display.showNamesAtMidZoom}
          onCheckedChange={(showNamesAtMidZoom) => saveSettingChange({ display: { showNamesAtMidZoom } })}
        />
      </SettingRow>
    </>
  );
}
