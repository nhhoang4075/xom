import type { UserSettings } from "@xom/protocol";
import { SegmentedControl, Select, Switch } from "@xom/ui";
import { useEffect, useMemo } from "react";
import type { SaveSettingChange } from "#src/hooks/use-account-settings.ts";
import { useMediaQuery } from "#src/hooks/use-media-query.ts";
import { applyReducedMotion, applyTheme } from "#src/lib/theme.ts";
import { timeZoneOptions } from "#src/lib/time-zone-options.ts";
import { SettingRow } from "./setting-row.tsx";

export function AppearanceSection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  const systemReducesMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  useEffect(() => {
    applyTheme(settings.theme);
    applyReducedMotion(settings.reducedMotion);
  }, [settings.theme, settings.reducedMotion]);

  const zones = useMemo(() => timeZoneOptions(settings.timeZone), [settings.timeZone]);
  const reducedMotion =
    settings.reducedMotion === "on" || (settings.reducedMotion === "system" && systemReducesMotion);

  return (
    <>
      <SettingRow title="Giao diện" hint="Sáng, tối hoặc theo máy của bạn." control="segmented">
        <SegmentedControl
          label="Giao diện"
          value={settings.theme}
          onValueChange={(theme) => saveSettingChange({ theme })}
          options={[
            { value: "light", label: "Sáng" },
            { value: "dark", label: "Tối" },
            { value: "system", label: "Hệ thống" },
          ]}
        />
      </SettingRow>
      <SettingRow title="Ngôn ngữ" hint="Ngôn ngữ của giao diện." control="select">
        <Select
          label="Ngôn ngữ"
          hideLabel
          value={settings.locale}
          onValueChange={(locale) => saveSettingChange({ locale })}
          options={[
            { value: "vi", label: "Tiếng Việt" },
            { value: "en", label: "English" },
          ]}
        />
      </SettingRow>
      <SettingRow title="Múi giờ" hint="Dùng cho giờ của sự kiện và lịch." control="select">
        <Select
          label="Múi giờ"
          hideLabel
          value={settings.timeZone}
          onValueChange={(timeZone) => saveSettingChange({ timeZone })}
          options={zones}
        />
      </SettingRow>
      <SettingRow
        title="Giảm chuyển động"
        hint="Tắt hiệu ứng trượt, nảy và lắc trên giao diện."
        control="switch"
      >
        <Switch
          label="Giảm chuyển động"
          hideLabel
          checked={reducedMotion}
          onCheckedChange={(on) => saveSettingChange({ reducedMotion: on ? "on" : "off" })}
        />
      </SettingRow>
    </>
  );
}
