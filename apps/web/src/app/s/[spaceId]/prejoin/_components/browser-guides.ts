export type BrowserName = "chrome" | "edge" | "firefox" | "safari";

export const BROWSER_GUIDES: Record<BrowserName, string> = {
  chrome: "https://support.google.com/chrome/answer/2693767?hl=vi",
  edge: "https://support.microsoft.com/vi-vn/windows/privacy/windows-camera-microphone-and-privacy",
  firefox: "https://support.mozilla.org/vi/kb/how-manage-your-camera-and-microphone-permissions",
  safari: "https://support.apple.com/vi-vn/guide/safari/ibrwe2159f50/mac",
};

export function detectBrowser(userAgent: string): BrowserName {
  if (/Edg\//.test(userAgent)) return "edge";
  if (/Firefox\//.test(userAgent)) return "firefox";
  if (/Chrome\/|CriOS\//.test(userAgent)) return "chrome";
  if (/Safari\//.test(userAgent)) return "safari";
  return "chrome";
}
