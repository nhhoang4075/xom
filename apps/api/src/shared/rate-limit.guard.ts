import { createHash } from "node:crypto";
import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import { RATE_LIMIT_WINDOW_SECONDS, type RateLimitRule } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG, RATE_LIMITER } from "#src/config/tokens.ts";
import { USER_ID } from "#src/shared/auth.guard.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

export function getClientIp(req: Request, trustCfConnectingIp: boolean): string {
  const cfIp = req.header("cf-connecting-ip");
  if (trustCfConnectingIp && cfIp?.trim()) return cfIp.trim();
  return req.ip || req.socket.remoteAddress || "127.0.0.1";
}

function valueAt(source: unknown, key: string): string | null {
  if (typeof source !== "object" || source === null) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Băm giá trị nhạy cảm (email, token) trước khi đưa vào khoá rate limit để Redis không giữ email hay token thô
 * (nhìn được qua `KEYS`, `MONITOR`, bản sao lưu). SHA-256 không khoá nên email đoán được vẫn có thể dò ngược nếu kẻ xấu đã
 * đọc được Redis; token feed đủ dài, ngẫu nhiên nên an toàn. TODO: dùng HMAC khi API có khoá bí mật riêng cho việc này.
 */
export function digestSubject(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

export function subjectFor(
  scope: RateLimitRule["scope"],
  req: Request,
  userId: string | null,
  clientIp: string,
): string {
  switch (scope) {
    case "user":
      return userId ? `user:${userId}` : `ip:${clientIp}`;
    case "ip":
      return `ip:${clientIp}`;
    case "email": {
      const email = valueAt(req.body, "email")?.trim().toLowerCase();
      return email ? `email:${digestSubject(email)}` : `ip:${clientIp}`;
    }
    case "token": {
      const token =
        valueAt(req.params, "feedToken") ?? valueAt(req.query, "feedToken") ?? valueAt(req.body, "feedToken");
      return token ? `token:${digestSubject(token)}` : `ip:${clientIp}`;
    }
    case "user_in_space": {
      const spaceId = valueAt(req.params, "spaceId") ?? valueAt(req.body, "spaceId");
      if (userId && spaceId) return `user:${userId}:space:${spaceId}`;
      return `ip:${clientIp}:space:${spaceId ?? "unknown"}`;
    }
  }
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

    const http = context.switchToHttp();
    const req = http.getRequest<Request & { [USER_ID]?: string }>();
    const res = http.getResponse<Response>();

    const userId = req[USER_ID] ?? null;
    const clientIp = getClientIp(req, this.config.trustCfConnectingIp);
    const rules: readonly RateLimitRule[] = endpoint.rateLimit?.length
      ? endpoint.rateLimit
      : [{ limit: userId ? 120 : 60, window: "minute", scope: userId ? "user" : "ip" }];
    const results = await Promise.all(
      rules.map((rule) =>
        this.limiter.consume({
          key: `endpoint:${endpoint.operationId}:${rule.scope}:${subjectFor(rule.scope, req, userId, clientIp)}`,
          policyName: rule.scope,
          limit: rule.limit,
          windowSeconds: RATE_LIMIT_WINDOW_SECONDS[rule.window],
        }),
      ),
    );

    res.setHeader("RateLimit-Policy", results.map((result) => result.policyHeader).join(", "));
    res.setHeader("RateLimit", results.map((result) => result.limitHeader).join(", "));

    const denied = results.filter((result) => !result.allowed);
    if (denied.length > 0) {
      const retryAfterMs = Math.max(...denied.map((result) => result.retryAfterMs));
      throw new AppError("rate_limited", "Bạn đang thao tác quá nhanh. Hãy thử lại sau.", {
        retryAfterMs,
      });
    }

    return true;
  }
}
