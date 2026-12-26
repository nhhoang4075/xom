import { createHash } from "node:crypto";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import { RATE_LIMIT_WINDOW_SECONDS, type RateLimitRule } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";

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

function normalizedEmailFor(req: Request): string | null {
  const email = valueAt(req.body, "email")?.trim().toLowerCase();
  return email || null;
}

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
      const email = normalizedEmailFor(req);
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

export const RATE_LIMITER_TIMEOUT_MS = 2000;

async function withinTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AppError("unavailable", "Dịch vụ giới hạn tốc độ không phản hồi. Hãy thử lại sau.")),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

type ApplyRateLimitParams = {
  limiter: RateLimiter;
  config: ApiConfig;
  operationId: string;
  rules: readonly RateLimitRule[] | undefined;
  req: Request;
  res: Response;
  userId: string | null;
  cost?: number;
  enforce?: boolean;
  timeoutMs?: number;
};

export async function applyRateLimit({
  limiter,
  config,
  operationId,
  rules,
  req,
  res,
  userId,
  cost = 1,
  enforce = true,
  timeoutMs = RATE_LIMITER_TIMEOUT_MS,
}: ApplyRateLimitParams): Promise<void> {
  const clientIp = getClientIp(req, config.trustCfConnectingIp);
  const appliedRules: readonly RateLimitRule[] = rules?.length
    ? rules
    : [{ limit: userId ? 120 : 60, window: "minute", scope: userId ? "user" : "ip" }];
  const results = await withinTimeout(
    Promise.all(
      appliedRules.map((rule) => {
        const key = [
          `endpoint:${operationId}`,
          rule.scope,
          ...(rule.distinctBy ? [`distinct:${rule.distinctBy}`] : []),
          subjectFor(rule.scope, req, userId, clientIp),
        ].join(":");
        return limiter.consume({
          key,
          policyName: rule.scope,
          limit: rule.limit,
          windowSeconds: RATE_LIMIT_WINDOW_SECONDS[rule.window],
          cost,
          ...(rule.distinctBy === "email"
            ? { distinctSubject: digestSubject(normalizedEmailFor(req) ?? `ip:${clientIp}`) }
            : {}),
        });
      }),
    ),
    timeoutMs,
  );

  const reported = results.filter((_, index) => {
    const rule = appliedRules[index];
    return !rule?.distinctBy && !rule?.onLimit;
  });
  if (reported.length > 0) {
    res.setHeader("RateLimit-Policy", reported.map((result) => result.policyHeader).join(", "));
    res.setHeader("RateLimit", reported.map((result) => result.limitHeader).join(", "));
  }

  const denied = results.filter(
    (result, index) => !result.allowed && appliedRules[index]?.onLimit !== "continue",
  );
  if (enforce && denied.length > 0) {
    const retryAfterMs = Math.max(...denied.map((result) => result.retryAfterMs));
    throw new AppError("rate_limited", "Bạn đang thao tác quá nhanh. Hãy thử lại sau.", {
      retryAfterMs,
    });
  }
}
