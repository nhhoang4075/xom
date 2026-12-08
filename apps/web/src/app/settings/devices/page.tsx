import { DeviceSection } from "#src/app/settings/_components/device-section.tsx";
import { SettingsPanel } from "#src/app/settings/_components/settings-panel.tsx";

export default function DevicesSettingsPage() {
  return (
    <SettingsPanel title="Thiết bị" scope="device">
      <DeviceSection />
    </SettingsPanel>
  );
}
