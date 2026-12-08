import type { ReactNode } from "react";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import { SettingsShell } from "./_components/settings-shell.tsx";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <OutsideFrame>
      <SettingsShell>{children}</SettingsShell>
    </OutsideFrame>
  );
}
