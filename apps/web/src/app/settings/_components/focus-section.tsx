import type { UserSettings } from "@xom/protocol";
import { Select, Switch } from "@xom/ui";
import type { SaveSettingChange } from "#src/hooks/use-account-settings.ts";
import { SettingRow } from "./setting-row.tsx";

export function FocusSection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  return (
    <>
      <SettingRow title="Nhịp mặc định" hint="Nhịp dùng khi bạn bắt đầu phiên tập trung." control="select">
        <Select
          label="Nhịp mặc định"
          hideLabel
          value={settings.focus.defaultRhythm}
          onValueChange={(defaultRhythm) => saveSettingChange({ focus: { defaultRhythm } })}
          options={[
            { value: "free", label: "Tự do" },
            { value: "25_5", label: "25 phút tập trung, 5 phút nghỉ" },
            { value: "50_10", label: "50 phút tập trung, 10 phút nghỉ" },
          ]}
        />
      </SettingRow>
      <SettingRow
        title="Trả lời hỏi thăm bằng thông báo đẩy"
        hint="Trả lời nhanh khi ứng dụng đang ở nền."
        control="switch"
      >
        <Switch
          label="Trả lời hỏi thăm bằng thông báo đẩy"
          hideLabel
          checked={settings.focus.checkViaPush}
          onCheckedChange={(checkViaPush) => saveSettingChange({ focus: { checkViaPush } })}
        />
      </SettingRow>
      <SettingRow title="Tự mở micro khi nghỉ" hint="Chỉ trong giờ nghỉ của nhịp chung." control="switch">
        <Switch
          label="Tự mở micro khi nghỉ"
          hideLabel
          checked={settings.focus.unmuteOnBreak}
          onCheckedChange={(unmuteOnBreak) => saveSettingChange({ focus: { unmuteOnBreak } })}
        />
      </SettingRow>
      <SettingRow
        title="Tham gia nhịp chung"
        hint="Khi bạn vào một phòng đang có nhịp chung."
        control="select"
      >
        <Select
          label="Tham gia nhịp chung"
          hideLabel
          value={settings.focus.autoJoinZoneRhythm}
          onValueChange={(autoJoinZoneRhythm) => saveSettingChange({ focus: { autoJoinZoneRhythm } })}
          options={[
            { value: "ask", label: "Hỏi mỗi lần" },
            { value: "always", label: "Luôn nhập" },
            { value: "never", label: "Không nhập" },
          ]}
        />
      </SettingRow>
    </>
  );
}
