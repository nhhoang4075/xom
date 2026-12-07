"use client";

import type { Theme, UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";
import { Icon, Menu } from "@xom/ui";
import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { applyTheme } from "#src/lib/theme.ts";

const CHOICES = [
  { theme: "light", label: "Sáng", icon: Sun },
  { theme: "dark", label: "Tối", icon: Moon },
  { theme: "system", label: "Theo hệ thống", icon: Monitor },
] as const;

export function ThemeMenu({ className }: { className?: string }) {
  const { value, update } = useOptimisticPatch<UserSettings, UpdateUserSettingsRequest>({
    queryKey: ["me", "settings"],
    load: () => api.settings(),
    apply: (base, patch) => ({ ...base, theme: patch.theme ?? base.theme }),
    save: (patch, server) => api.updateSettings({ ...patch, revision: server.revision }),
  });
  const theme: Theme | undefined = value?.theme;

  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  const current = CHOICES.find((choice) => choice.theme === theme) ?? CHOICES[2];

  return (
    <Menu
      align="end"
      trigger={
        <button type="button" className={className} aria-label={`Giao diện: ${current.label}`}>
          <Icon icon={current.icon} />
        </button>
      }
      items={CHOICES.map((choice) => ({
        key: choice.theme,
        label: choice.label,
        icon: choice.icon,
        shortcut: choice.theme === theme ? "✓" : undefined,
        disabled: !value,
        onSelect: () => update({ theme: choice.theme }),
      }))}
    />
  );
}
