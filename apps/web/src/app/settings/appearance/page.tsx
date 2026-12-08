"use client";

import { AccountSettingsPanel } from "#src/app/settings/_components/account-settings-panel.tsx";
import { AppearanceSection } from "#src/app/settings/_components/appearance-section.tsx";

export default function AppearancePage() {
  return (
    <AccountSettingsPanel title="Giao diện">
      {(settings, save) => <AppearanceSection settings={settings} saveSettingChange={save} />}
    </AccountSettingsPanel>
  );
}
