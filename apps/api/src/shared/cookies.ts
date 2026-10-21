import { apiPath, REFRESH_COOKIE } from "@xom/protocol";
import type { Request, Response } from "express";

/** Path của cookie RefreshToken: chỉ gửi tới `/v1/auth` (`/auth/refresh`, `/auth/logout`), spec/05 §2. */
export const REFRESH_COOKIE_PATH = apiPath("/auth");

/** Đọc giá trị cookie `name` từ header `Cookie` của request; trả `null` nếu không có hoặc không giải mã được. */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Thuộc tính cookie `xom_rt` theo spec/05 §2: `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth`. `Secure` ở mọi môi trường, kể cả dev/test (`_decisions.md`). */
const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: REFRESH_COOKIE_PATH,
} as const;

/** Đặt cookie RefreshToken `xom_rt`, hết hạn vào `expiresAt`. */
export function setRefreshCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE, token, { ...REFRESH_COOKIE_OPTIONS, expires: expiresAt });
}

/** Xoá cookie RefreshToken (đăng xuất). */
export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, REFRESH_COOKIE_OPTIONS);
}
