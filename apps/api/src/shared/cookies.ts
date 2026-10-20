import { REFRESH_COOKIE } from "@xom/protocol";
import type { Request, Response } from "express";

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

/** Đặt cookie phiên `httpOnly`, `SameSite=Lax`, `Path=/` (để xác thực cả các endpoint khác), hết hạn vào `expiresAt`. */
export function setSessionCookie(res: Response, secure: boolean, token: string, expiresAt: Date) {
  // Path=/ (not /v1/auth) so the cookie also authenticates every other endpoint
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Xoá cookie phiên (đăng xuất). */
export function clearSessionCookie(res: Response, secure: boolean) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
  });
}
