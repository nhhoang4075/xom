import type { UserSettings } from "@xom/protocol";
import { Select, Switch } from "@xom/ui";
import type { SaveSettingChange } from "#src/hooks/use-account-settings.ts";
import { SettingRow } from "./setting-row.tsx";

export function PrivacySection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  return (
    <>
      <SettingRow title="Ai được nhắn tin riêng cho bạn" hint="Chỉ ảnh hưởng tin nhắn mới." control="select">
        <Select
          label="Ai được nhắn tin riêng cho bạn"
          hideLabel
          value={settings.privacy.dmFrom}
          onValueChange={(dmFrom) => saveSettingChange({ privacy: { dmFrom } })}
          options={[
            { value: "everyone", label: "Mọi người" },
            { value: "shared_spaces", label: "Người chung xóm" },
            { value: "following", label: "Người tôi theo dõi" },
            { value: "nobody", label: "Không ai" },
          ]}
        />
      </SettingRow>
      <SettingRow
        title="Ai thấy bạn đang trực tuyến"
        hint="Trạng thái hiện cạnh ảnh đại diện."
        control="select"
      >
        <Select
          label="Ai thấy bạn đang trực tuyến"
          hideLabel
          value={settings.privacy.presenceVisibleTo}
          onValueChange={(presenceVisibleTo) => saveSettingChange({ privacy: { presenceVisibleTo } })}
          options={[
            { value: "everyone", label: "Mọi người" },
            { value: "friends", label: "Bạn bè" },
            { value: "shared_spaces", label: "Người chung xóm" },
            { value: "nobody", label: "Không ai" },
          ]}
        />
      </SettingRow>
      <SettingRow
        title="Hiện “đang tập trung”"
        hint="Người khác thấy bạn đang trong phiên tập trung."
        control="switch"
      >
        <Switch
          label="Hiện “đang tập trung”"
          hideLabel
          checked={settings.privacy.showFocusing}
          onCheckedChange={(showFocusing) => saveSettingChange({ privacy: { showFocusing } })}
        />
      </SettingRow>
      <SettingRow
        title="Xuất hiện trong bản tóm tắt"
        hint="Bài tóm tắt của người khác nêu tên bạn và hiện trên trang của bạn."
        control="switch"
      >
        <Switch
          label="Xuất hiện trong bản tóm tắt"
          hideLabel
          checked={settings.privacy.appearInRecaps}
          onCheckedChange={(appearInRecaps) => saveSettingChange({ privacy: { appearInRecaps } })}
        />
      </SettingRow>
    </>
  );
}
