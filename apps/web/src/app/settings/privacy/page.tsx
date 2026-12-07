"use client";

import { AccountSettingsPanel } from "#src/app/settings/_components/account-settings-panel.tsx";
import { PrivacySection } from "#src/app/settings/_components/privacy-section.tsx";

export default function PrivacyPage() {
  return (
    <AccountSettingsPanel title="Riêng tư">
      {(settings, save) => <PrivacySection settings={settings} saveSettingChange={save} />}
    </AccountSettingsPanel>
  );
}
