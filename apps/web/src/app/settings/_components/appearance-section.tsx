import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";
import { useEffect } from "react";
import { applyReducedMotion, applyTheme } from "#src/lib/theme.ts";

const ALL_TIME_ZONES: string[] = (() => {
  try {
    const list =
      typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("timeZone")
        : [];
    const set = new Set(["Asia/Ho_Chi_Minh", ...list]);
    return Array.from(set).sort();
  } catch {
    return [
      "America/Los_Angeles",
      "America/New_York",
      "Asia/Bangkok",
      "Asia/Ho_Chi_Minh",
      "Asia/Seoul",
      "Asia/Singapore",
      "Asia/Tokyo",
      "Europe/London",
      "Europe/Paris",
      "UTC",
    ];
  }
})();

/** Lưu một thay đổi cài đặt theo kiểu optimistic (spec/10-ui.md §6.3). */
type SaveSettingChange = (patch: UpdateUserSettingsRequest) => void;

/** Mục Giao diện: chủ đề, ngôn ngữ, múi giờ, giảm chuyển động. */
export function AppearanceSection({
  settings,
  saveSettingChange,
}: {
  settings: UserSettings;
  saveSettingChange: SaveSettingChange;
}) {
  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    applyReducedMotion(settings.reducedMotion);
  }, [settings.reducedMotion]);

  const timeZoneOptions = !ALL_TIME_ZONES.includes(settings.timeZone)
    ? [settings.timeZone, ...ALL_TIME_ZONES]
    : ALL_TIME_ZONES;

  return (
    <div className="stack">
      <h2
        style={{
          fontSize: "var(--xom-text-lg)",
          color: "var(--xom-color-text)",
          textTransform: "none",
        }}
      >
        Giao diện & Ngôn ngữ
      </h2>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Chủ đề
        </span>
        <select
          value={settings.theme}
          onChange={(e) => void saveSettingChange({ theme: e.target.value as UserSettings["theme"] })}
          style={{
            padding: "var(--xom-space-2) var(--xom-space-3)",
            borderRadius: "var(--xom-radius-sm)",
            border: "1px solid var(--xom-color-border-control)",
            background: "var(--xom-color-surface)",
            color: "var(--xom-color-text)",
          }}
        >
          <option value="system">Theo hệ thống</option>
          <option value="light">Sáng</option>
          <option value="dark">Tối</option>
        </select>
      </label>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Ngôn ngữ
        </span>
        <select
          value={settings.locale}
          onChange={(e) => void saveSettingChange({ locale: e.target.value as UserSettings["locale"] })}
          style={{
            padding: "var(--xom-space-2) var(--xom-space-3)",
            borderRadius: "var(--xom-radius-sm)",
            border: "1px solid var(--xom-color-border-control)",
            background: "var(--xom-color-surface)",
            color: "var(--xom-color-text)",
          }}
        >
          <option value="vi">Tiếng Việt</option>
          <option value="en">English</option>
        </select>
      </label>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Múi giờ
        </span>
        <select
          value={settings.timeZone}
          onChange={(e) => void saveSettingChange({ timeZone: e.target.value })}
          style={{
            padding: "var(--xom-space-2) var(--xom-space-3)",
            borderRadius: "var(--xom-radius-sm)",
            border: "1px solid var(--xom-color-border-control)",
            background: "var(--xom-color-surface)",
            color: "var(--xom-color-text)",
          }}
        >
          {timeZoneOptions.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
      </label>

      <label className="stack" style={{ gap: "var(--xom-space-1)" }}>
        <span className="muted" style={{ fontSize: "var(--xom-text-sm)" }}>
          Giảm chuyển động
        </span>
        <select
          value={settings.reducedMotion}
          onChange={(e) =>
            void saveSettingChange({
              reducedMotion: e.target.value as UserSettings["reducedMotion"],
            })
          }
          style={{
            padding: "var(--xom-space-2) var(--xom-space-3)",
            borderRadius: "var(--xom-radius-sm)",
            border: "1px solid var(--xom-color-border-control)",
            background: "var(--xom-color-surface)",
            color: "var(--xom-color-text)",
          }}
        >
          <option value="system">Theo hệ thống</option>
          <option value="on">Bật (giảm rung lắc, hiệu ứng nhanh)</option>
          <option value="off">Tắt</option>
        </select>
      </label>
    </div>
  );
}
