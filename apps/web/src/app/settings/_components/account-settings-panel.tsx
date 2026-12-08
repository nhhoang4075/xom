"use client";

import type { UserSettings } from "@xom/protocol";
import { Skeleton } from "@xom/ui";
import type { ReactNode } from "react";
import { FormError } from "#src/components/form-message.tsx";
import { type SaveSettingChange, useAccountSettings } from "#src/hooks/use-account-settings.ts";
import { SettingsPanel } from "./settings-panel.tsx";

export function AccountSettingsPanel({
  title,
  children,
}: {
  title: string;
  children: (settings: UserSettings, save: SaveSettingChange) => ReactNode;
}) {
  const { settings, save, error } = useAccountSettings();

  return (
    <SettingsPanel title={title} scope="account">
      {error ? <FormError>{error}</FormError> : null}
      {settings ? (
        children(settings, save)
      ) : error ? null : (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      )}
    </SettingsPanel>
  );
}
