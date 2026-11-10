import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG, RATE_LIMITER } from "#src/config/tokens.ts";
import { USER_ID } from "#src/shared/auth.guard.ts";
import { applyRateLimit } from "#src/shared/rate-limit.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

export { digestSubject, getClientIp, subjectFor } from "#src/shared/rate-limit.ts";

/**
 * Guard giới hạn tốc độ (spec/05 §6):
 * - Bỏ qua `/health` và `/.well-known/jwks.json`.
 * - Nếu endpoint có `rateLimit` riêng: áp dụng luật riêng của endpoint.
 * - Nếu không có luật riêng: áp dụng luật mặc định (120 req/phút/user hoặc 60 req/phút/IP).
 * - Đính kèm headers `RateLimit-Policy` và `RateLimit` (draft -11 RFC 9651).
 * - Vượt: ném `AppError("rate_limited")` kèm `retryAfterMs` để ErrorFilter trả 429 và header `Retry-After`.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(RATE_LIMITER) private limiter: RateLimiter,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return true;

    const endpoint = endpointOfRoute(context.getClass(), context.getHandler());
    if (!endpoint) return true;

    // Bỏ qua /health và /.well-known/jwks.json
    if (endpoint.path === "/health" || endpoint.path === "/.well-known/jwks.json") {
      return true;
    }

    // POST /spaces kiểm tra replay trong IdempotencyInterceptor trước khi tính lượt.
    if (endpoint.operationId === "createSpace") return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request & { [USER_ID]?: string }>();
    const res = http.getResponse<Response>();

    await applyRateLimit({
      limiter: this.limiter,
      config: this.config,
      operationId: endpoint.operationId,
      rules: endpoint.rateLimit,
      req,
      res,
      userId: req[USER_ID] ?? null,
    });

    return true;
  }
}
