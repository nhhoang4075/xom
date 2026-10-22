import type { IdGenerator } from "@xom/core/ports/id";
import type { NextFunction, Request, Response } from "express";

export const REQUEST_ID_HEADER = "x-request-id";
const VALID_REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Middleware chuẩn hoá `x-request-id` (spec/05 §3):
 * - Nếu client gửi header `x-request-id` hợp lệ (1-64 ký tự alphanumeric, `-`, `_`), dùng giá trị đó.
 * - Nếu thiếu hoặc sai định dạng: sinh UUIDv7 mới qua port `IdGenerator`.
 * - Đính kèm header `x-request-id` vào cả response để client theo dõi.
 */
export function requestIdMiddleware(ids: Pick<IdGenerator, "uuid">) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.header(REQUEST_ID_HEADER);
    const requestId = header && VALID_REQUEST_ID.test(header) ? header : ids.uuid();
    req.headers[REQUEST_ID_HEADER] = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  };
}
