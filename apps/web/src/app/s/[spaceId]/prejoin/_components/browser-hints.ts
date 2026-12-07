export type BrowserName = "chrome" | "edge" | "firefox" | "safari";

export const BROWSER_HINTS: Record<BrowserName, string> = {
  chrome:
    "Chrome: bấm biểu tượng bên trái địa chỉ, chọn Cài đặt trang web, đặt Camera và Micro thành Cho phép.",
  edge: "Edge: bấm biểu tượng ổ khoá, chọn Quyền cho trang web, đổi Camera và Micro từ Chặn sang Cho phép.",
  firefox:
    "Firefox: bấm biểu tượng bên trái địa chỉ, xoá quyền Camera và Micro đang bị chặn rồi tải lại trang.",
  safari: "Safari: mở Cài đặt cho trang web, đặt Camera và Micro thành Cho phép.",
};

export function detectBrowser(userAgent: string): BrowserName {
  if (/Edg\//.test(userAgent)) return "edge";
  if (/Firefox\//.test(userAgent)) return "firefox";
  if (/Chrome\/|CriOS\//.test(userAgent)) return "chrome";
  if (/Safari\//.test(userAgent)) return "safari";
  return "chrome";
}
