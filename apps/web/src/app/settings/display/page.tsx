"use client";

import { AccountSettingsPanel } from "#src/app/settings/_components/account-settings-panel.tsx";
import { DisplaySection } from "#src/app/settings/_components/display-section.tsx";

export default function DisplayPage() {
  return (
    <AccountSettingsPanel title="Hiển thị">
      {(settings, save) => <DisplaySection settings={settings} saveSettingChange={save} />}
    </AccountSettingsPanel>
  );
}
