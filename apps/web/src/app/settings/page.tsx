import { AccountSection } from "./_components/account-section.tsx";
import { SettingsPanel } from "./_components/settings-panel.tsx";

export default function AccountPage() {
  return (
    <SettingsPanel title="Tài khoản" scope="account">
      <AccountSection />
    </SettingsPanel>
  );
}
