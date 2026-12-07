import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { Db } from "@xom/db";
import { AppError, completeIdempotency, reserveIdempotency } from "@xom/services";
import type { Response } from "express";
import { from, lastValueFrom, map } from "rxjs";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG, DB, RATE_LIMITER } from "#src/config/tokens.ts";
import { USER_ID } from "#src/shared/auth.guard.ts";
import { BODY_ERROR, type RequestWithBodyError } from "#src/shared/json-body.ts";
import { applyRateLimit } from "#src/shared/rate-limit.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

/**
 * Interceptor idempotency toàn cục (spec/05 §5):
 * - Áp dụng tự động cho mọi endpoint có cờ `idempotent: true` trong contract.
 * - Yêu cầu header `Idempotency-Key` (hoặc `idempotency-key`) từ 8 đến 64 ký tự.
 * - Lưu giữ chỗ, chạy handler và ghi kết quả trong cùng transaction; request song song chờ khoá rồi phát lại response.
 * - Lỗi ở handler hoặc khi ghi response làm rollback cả thao tác và giữ chỗ.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(RATE_LIMITER) private limiter: RateLimiter,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== "http") return next.handle();

    const endpoint = endpointOfRoute(context.getClass(), context.getHandler());
    if (!endpoint?.idempotent) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<RequestWithBodyError & { [USER_ID]?: string }>();
    const res = http.getResponse<Response>();
    const deferredRateLimit = endpoint.operationId === "createSpace";
    const applyDeferredRateLimit = (cost: number, enforce = true) =>
      applyRateLimit({
        limiter: this.limiter,
        config: this.config,
        operationId: endpoint.operationId,
        rules: endpoint.rateLimit,
        req,
        res,
        userId: req[USER_ID] ?? null,
        cost,
        enforce,
      });

    const bodyError = req[BODY_ERROR];
    if (bodyError) {
      await applyDeferredRateLimit(1);
      throw bodyError;
    }

    const key = req.header("idempotency-key");
    if (!key) {
      if (deferredRateLimit) await applyDeferredRateLimit(1);
      throw new AppError("idempotency_key_missing", "Thiếu header Idempotency-Key.");
    }
    if (key.length < 8 || key.length > 64) {
      if (deferredRateLimit) await applyDeferredRateLimit(1);
      throw new AppError("idempotency_key_missing", "Header Idempotency-Key phải từ 8 đến 64 ký tự.");
    }

    const userId = req[USER_ID];
    if (!userId) {
      if (deferredRateLimit) await applyDeferredRateLimit(1);
      throw new AppError("unauthenticated", "Chưa đăng nhập.");
    }

    return from(
      this.db.transaction(async (tx) => {
        let stored: Awaited<ReturnType<typeof reserveIdempotency>>;
        try {
          stored = await reserveIdempotency({
            db: tx,
            userId,
            key,
            operationId: endpoint.operationId,
            body: req.body,
          });
        } catch (error) {
          if (deferredRateLimit) await applyDeferredRateLimit(1);
          throw error;
        }

        if (stored && deferredRateLimit) {
          await applyDeferredRateLimit(0, false);
          return stored;
        }
        if (stored) return stored;

        if (deferredRateLimit) await applyDeferredRateLimit(1);

        const response = await lastValueFrom(next.handle());
        const statusCode = res.statusCode || endpoint.status || 200;
        await completeIdempotency(tx, userId, key, statusCode, response);
        return { statusCode, response };
      }),
    ).pipe(
      map((stored) => {
        res.status(stored.statusCode);
        return stored.response;
      }),
    );
  }
}
