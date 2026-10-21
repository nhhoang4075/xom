import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import { RATE_LIMITER } from "#src/config/tokens.ts";
import { USER_ID } from "#src/shared/auth.guard.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

function getClientIp(req: Request): string {
  const cfIp = req.header("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  return req.ip || req.socket.remoteAddress || "127.0.0.1";
}

type ParsedRule = {
  limit: number;
  windowSeconds: number;
  scope: "user" | "ip" | "token";
};

export function parseRateLimit(rateLimitStr: string): ParsedRule | null {
  const match = /(\d+)\/(ngày|giờ|phút)\/(user|ip|token)/i.exec(rateLimitStr);
  if (!match) return null;
  const limit = Number.parseInt(match[1] ?? "0", 10);
  const unit = (match[2] ?? "").toLowerCase();
  const scope = (match[3] ?? "").toLowerCase() as "user" | "ip" | "token";
  const windowSeconds = unit === "ngày" ? 86400 : unit === "giờ" ? 3600 : 60;
  return { limit, windowSeconds, scope };
}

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
  constructor(@Inject(RATE_LIMITER) private limiter: RateLimiter) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return true;

    const endpoint = endpointOfRoute(context.getClass(), context.getHandler());
    if (!endpoint) return true;

    // Bỏ qua /health và /.well-known/jwks.json
    if (endpoint.path === "/health" || endpoint.path === "/.well-known/jwks.json") {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request & { [USER_ID]?: string }>();
    const res = http.getResponse<Response>();

    const userId = req[USER_ID] ?? null;
    const clientIp = getClientIp(req);

    // Xác định luật cần áp dụng
    let policyName = userId ? "user" : "ip";
    let limit = userId ? 120 : 60;
    let windowSeconds = 60;
    let key = userId ? `user:${userId}` : `ip:${clientIp}`;

    if (endpoint.rateLimit) {
      const parsed = parseRateLimit(endpoint.rateLimit);
      if (parsed) {
        limit = parsed.limit;
        windowSeconds = parsed.windowSeconds;
        policyName = endpoint.operationId;
        const subject = parsed.scope === "user" && userId ? userId : clientIp;
        key = `endpoint:${endpoint.operationId}:${parsed.scope}:${subject}`;
      }
    }

    const result = await this.limiter.consume({
      key,
      policyName,
      limit,
      windowSeconds,
    });

    res.setHeader("RateLimit-Policy", result.policyHeader);
    res.setHeader("RateLimit", result.limitHeader);

    if (!result.allowed) {
      throw new AppError("rate_limited", "Bạn đang thao tác quá nhanh. Hãy thử lại sau.", {
        retryAfterMs: result.retryAfterMs,
      });
    }

    return true;
  }
}
