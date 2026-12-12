import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { Db } from "@xom/db";
import { IDEMPOTENCY_HEADER, Id } from "@xom/protocol";
import { AppError, completeIdempotency, reserveIdempotency } from "@xom/services";
import type { Response } from "express";
import { from, lastValueFrom, map } from "rxjs";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG, DB, RATE_LIMITER } from "#src/config/tokens.ts";
import { USER_ID } from "#src/shared/auth.guard.ts";
import { parse } from "#src/shared/contract.ts";
import { BODY_ERROR, type RequestWithBodyError } from "#src/shared/json-body.ts";
import { applyRateLimit } from "#src/shared/rate-limit.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

/**
 * Reserves the request intent and stores the response in the handler's transaction (spec/05 §5).
 * Concurrent requests wait for the reservation and replay the committed response.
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

    const key = req.header(IDEMPOTENCY_HEADER);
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

    const params = endpoint.params ? parse(endpoint.params, req.params) : undefined;
    if (endpoint.params && params) {
      for (const [name, value] of Object.entries(params)) {
        if (endpoint.params.shape[name] === Id && typeof value === "string")
          params[name] = value.toLowerCase();
      }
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
            body: params ? { params, body: req.body ?? null } : req.body,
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
