import type { Request, Response } from "express";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Middleware chống CSRF cho mọi request ghi (POST/PUT/PATCH/DELETE), vì cookie phiên xác thực cả mọi endpoint.
 * Request ghi phải đến từ origin web (trình duyệt luôn gửi `Origin`) hoặc mang Bearer token (trang khác không gắn được). Body phải là JSON để form HTML thường không chạm được handler. Sai thì trả 403 hoặc 415.
 */
export function writeGuard(webOrigin: string) {
  return (req: Request, res: Response, next: () => void) => {
    if (!WRITE_METHODS.has(req.method)) return next();
    const origin = req.headers.origin;
    const bearer = req.headers.authorization?.startsWith("Bearer ") ?? false;
    if (origin ? origin !== webOrigin : !bearer) {
      res.status(403).json({ error: { code: "forbidden", message: "Yêu cầu không đến từ Xóm." } });
      return;
    }
    const hasBody =
      Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (hasBody && !req.is("application/json")) {
      res.status(415).json({ error: { code: "bad_request", message: "Chỉ nhận JSON." } });
      return;
    }
    next();
  };
}
