"use client";

import { AccountSettingsPanel } from "#src/app/settings/_components/account-settings-panel.tsx";
import { FocusBoard } from "#src/app/settings/_components/focus-board.tsx";
import { FocusSection } from "#src/app/settings/_components/focus-section.tsx";

export default function FocusPage() {
  return (
    <>
      <AccountSettingsPanel title="Tập trung">
        {(settings, save) => <FocusSection settings={settings} saveSettingChange={save} />}
      </AccountSettingsPanel>
      <FocusBoard />
    </>
  );
}
