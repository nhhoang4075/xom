import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import type { ErrorCode } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { Response } from "express";

/** Bảng đổi mã lỗi ứng dụng (`ErrorCode`) sang mã HTTP (spec/05 §3). */
const STATUS: Record<string, number> = {
  bad_request: 400,
  validation_failed: 400,
  idempotency_key_missing: 400,
  human_check_failed: 400,
  unauthenticated: 401,
  token_expired: 401,
  forbidden: 403,
  level_required: 403,
  not_found: 404,
  conflict: 409,
  idempotency_conflict: 409,
  handle_taken: 409,
  insufficient_funds: 409,
  slot_limit_reached: 409,
  quota_exceeded: 409,
  cap_reached: 409,
  gone: 410,
  payload_too_large: 413,
  file_too_large: 413,
  file_type_not_allowed: 415,
  rate_limited: 429,
  unavailable: 503,
  internal: 500,
};

/** Mã HTTP của một `ErrorCode`; mã lạ trả 400. */
export const statusOf = (code: ErrorCode) => STATUS[code] ?? 400;

/**
 * Bộ lọc lỗi toàn cục của Nest: đổi mọi lỗi thành body `{ error: { code, message, details? } }` (spec/05 §3).
 * `AppError` dùng mã của nó; `HttpException` của Nest quy về `not_found`, `payload_too_large`, `unauthenticated` hoặc `bad_request`; lỗi lạ ghi log và trả 500 `internal`.
 */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  /** Nest gọi khi một handler ném lỗi: `AppError` → mã HTTP theo `code`; lỗi Nest → 400/401/404/413; lỗi lạ → 500 và ghi log. */
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const body = (code: ErrorCode, message: string, details?: Record<string, unknown>) => ({
      error: { code, message, ...(details ? { details } : {}) },
    });
    if (e instanceof AppError) {
      res.status(statusOf(e.code)).json(body(e.code, e.message, e.details));
    } else if (e instanceof HttpException) {
      const status = e.getStatus();
      const code: ErrorCode =
        status === 404
          ? "not_found"
          : status === 413
            ? "payload_too_large"
            : status === 401
              ? "unauthenticated"
              : "bad_request";
      res.status(status).json(body(code, status === 404 ? "Không tìm thấy." : "Yêu cầu không hợp lệ."));
    } else {
      console.error(e);
      res.status(500).json(body("internal", "Có lỗi ở phía máy chủ. Hãy thử lại sau."));
    }
  }
}
