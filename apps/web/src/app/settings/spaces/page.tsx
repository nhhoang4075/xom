import { SettingsPanel } from "#src/app/settings/_components/settings-panel.tsx";
import { SpaceSection } from "#src/app/settings/_components/space-section.tsx";

export default function SpacesSettingsPage() {
  return (
    <SettingsPanel title="Xóm của tôi" scope="space">
      <SpaceSection />
    </SettingsPanel>
  );
}
