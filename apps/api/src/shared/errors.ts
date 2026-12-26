import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import { type ErrorCode, endpointById, endpointPath } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import { REQUEST_ID_HEADER } from "#src/shared/request-id.middleware.ts";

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
  vote_required: 409,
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

export const statusOf = (code: ErrorCode) => STATUS[code] ?? 400;

const spacePurchasePath = endpointPath(endpointById("createSpacePurchase"));

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const requestId =
      (res.getHeader(REQUEST_ID_HEADER) as string | undefined) ?? req.header(REQUEST_ID_HEADER) ?? undefined;

    const buildBody = (
      code: ErrorCode,
      message: string,
      details?: Record<string, unknown>,
      retryAfterMs?: number,
    ) => ({
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        ...(requestId ? { requestId } : {}),
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      },
    });

    if (e instanceof AppError) {
      let retryAfterMs: number | undefined;
      if (e.code === "rate_limited") {
        const rawMs = (e.details as { retryAfterMs?: number } | undefined)?.retryAfterMs;
        if (typeof rawMs === "number" && rawMs >= 0) {
          retryAfterMs = rawMs;
          const retryAfterSec = Math.max(1, Math.ceil(rawMs / 1000));
          res.setHeader("Retry-After", String(retryAfterSec));
        }
      }
      const status =
        e.code === "level_required" && req.method === "POST" && req.route?.path === spacePurchasePath
          ? 409
          : statusOf(e.code);
      res.status(status).json(buildBody(e.code, e.message, e.details, retryAfterMs));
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
      res.status(status).json(buildBody(code, status === 404 ? "Không tìm thấy." : "Yêu cầu không hợp lệ."));
    } else if ((e as { type?: unknown } | null)?.type === "entity.too.large") {
      res.status(413).json(buildBody("payload_too_large", "Yêu cầu quá lớn."));
    } else {
      console.error(`[500][requestId=${requestId ?? "unknown"}]`, e);
      res.status(500).json(buildBody("internal", "Có lỗi ở phía máy chủ. Hãy thử lại sau."));
    }
  }
}
