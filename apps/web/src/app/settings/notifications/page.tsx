"use client";

import { AccountSettingsPanel } from "#src/app/settings/_components/account-settings-panel.tsx";
import { NotificationsSection } from "#src/app/settings/_components/notifications-section.tsx";

export default function NotificationsPage() {
  return (
    <AccountSettingsPanel title="Thông báo">
      {(settings, save) => <NotificationsSection settings={settings} saveSettingChange={save} />}
    </AccountSettingsPanel>
  );
}
