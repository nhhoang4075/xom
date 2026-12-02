import { AppError } from "@xom/services";
import type { Request } from "express";

export function requireJsonBody() {
  return (req: Request, _res: unknown, next: () => void) => {
    if (req.path.startsWith("/dev/objects/")) return next();
    const hasBody =
      Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (hasBody && !req.is("application/json")) throw new AppError("bad_request", "Chỉ nhận JSON.");
    next();
  };
}
