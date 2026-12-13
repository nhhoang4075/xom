import type { Theme, UserSettings } from "@xom/protocol";

export type ReducedMotion = UserSettings["reducedMotion"];

export function applyAccountDisplaySettings(settings: Pick<UserSettings, "theme" | "reducedMotion">): void {
  applyTheme(settings.theme);
  applyReducedMotion(settings.reducedMotion);
  setThemeCookie(settings.theme);
}

export function resetAccountDisplaySettings(): void {
  applyTheme(undefined);
  applyReducedMotion(undefined);
  clearThemeCookie();
}

export function applyTheme(theme: Theme | undefined): void {
  if (typeof document === "undefined") return;
  if (theme === "dark" || theme === "light") {
    document.documentElement.setAttribute("data-theme", theme);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

export function setThemeCookie(theme: Theme): void {
  if (typeof document === "undefined") return;
  // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not available in every supported browser.
  document.cookie = `xom_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

export function clearThemeCookie(): void {
  if (typeof document === "undefined") return;
  // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not available in every supported browser.
  document.cookie = "xom_theme=; Path=/; Max-Age=0; SameSite=Lax; Secure";
}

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

// TODO(spec/02 §6.1, #49): change <html lang> only once the app has a matching translation; keep lang="vi" until then.
