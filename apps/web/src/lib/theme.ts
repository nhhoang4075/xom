import type { Theme, UserSettings } from "@xom/protocol";

/**
 * Áp dụng cài đặt hiển thị (chủ đề, giảm chuyển động) lên thẻ `<html>` (spec/10-ui.md §7.2, §8).
 * Thuộc tính được suy từ cài đặt người dùng đang hiển thị và cập nhật qua effect để luôn đồng bộ.
 */

export type ReducedMotion = UserSettings["reducedMotion"];

/** Áp cài đặt hiển thị lấy từ server sau khi tải tài khoản. */
export function applyAccountDisplaySettings(settings: Pick<UserSettings, "theme" | "reducedMotion">): void {
  applyTheme(settings.theme);
  applyReducedMotion(settings.reducedMotion);
  setThemeCookie(settings.theme);
}

/** Xoá cài đặt hiển thị trên trình duyệt khi phiên đăng nhập kết thúc. */
export function resetAccountDisplaySettings(): void {
  applyTheme(undefined);
  applyReducedMotion(undefined);
  clearThemeCookie();
}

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

/** Ghi theme một năm để server đặt data-theme trước lần vẽ kế tiếp (spec/_decisions.md, cookie xom_theme). */
export function setThemeCookie(theme: Theme): void {
  if (typeof document === "undefined") return;
  // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not available in every supported browser.
  document.cookie = `xom_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

/** Xoá theme đã lưu trên trình duyệt khi đăng xuất. */
export function clearThemeCookie(): void {
  if (typeof document === "undefined") return;
  // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not available in every supported browser.
  document.cookie = "xom_theme=; Path=/; Max-Age=0; SameSite=Lax; Secure";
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

// TODO(spec/02 §6.1, #49): chỉ đổi <html lang> khi ứng dụng có bản dịch tương ứng; hiện giữ nguyên lang="vi".
