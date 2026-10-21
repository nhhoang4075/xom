import type { Theme, UserSettings } from "@xom/protocol";

/**
 * Áp dụng cài đặt hiển thị (chủ đề, giảm chuyển động) lên thẻ `<html>` (spec/10-ui.md §7.2, §8).
 * Thuộc tính được suy từ cài đặt người dùng đang hiển thị và cập nhật qua effect để luôn đồng bộ.
 */

export type ReducedMotion = UserSettings["reducedMotion"];

/**
 * Áp dụng chủ đề sáng/tối lên thẻ `<html>` (spec/10-ui.md §8).
 * Mặc định theo hệ thống (không có thuộc tính); "light" hoặc "dark" đặt thuộc tính data-theme.
 */
export function applyTheme(theme: Theme | undefined): void {
  if (typeof document === "undefined") return;
  if (theme === "dark" || theme === "light") {
    document.documentElement.setAttribute("data-theme", theme);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

/**
 * Áp dụng cài đặt giảm chuyển động lên thẻ `<html>` (spec/10-ui.md §7.2).
 * - "system": theo hệ thống (không có thuộc tính data-motion).
 * - "on": ép giảm rung lắc / hiệu ứng nhanh (data-motion="reduce").
 * - "off": ghi đè prefers-reduced-motion của hệ thống để chạy hiệu ứng bình thường (data-motion="normal").
 */
export function applyReducedMotion(motion: ReducedMotion | undefined): void {
  if (typeof document === "undefined") return;
  if (motion === "on") {
    document.documentElement.setAttribute("data-motion", "reduce");
  } else if (motion === "off") {
    document.documentElement.setAttribute("data-motion", "normal");
  } else {
    document.documentElement.removeAttribute("data-motion");
  }
}

// TODO(spec/02 §6.1): chỉ đổi <html lang> khi ứng dụng hỗ trợ đa ngôn ngữ (i18n). Hiện giữ nguyên lang="vi".

/**
 * Áp dụng toàn bộ cài đặt hiển thị (chủ đề, giảm chuyển động).
 */
export function applyDisplaySettings(settings: { theme?: Theme; reducedMotion?: ReducedMotion }): void {
  if (settings.theme !== undefined) applyTheme(settings.theme);
  if (settings.reducedMotion !== undefined) applyReducedMotion(settings.reducedMotion);
}
