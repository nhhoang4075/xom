import { AppError } from "@xom/services";
import type { Request } from "express";

/**
 * Middleware: request có body thì body phải là JSON (`Content-Type: application/json`), sai thì ném `AppError` `bad_request` để `ErrorFilter` trả 400 (spec/05 §1 "Định dạng", §3; không dùng 415).
 * Nhờ vậy form HTML thường cũng không chạm được handler.
 */
export function requireJsonBody() {
  return (req: Request, _res: unknown, next: () => void) => {
    const hasBody =
      Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (hasBody && !req.is("application/json")) throw new AppError("bad_request", "Chỉ nhận JSON.");
    next();
  };
}
