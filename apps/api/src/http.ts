import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
  Injectable,
} from "@nestjs/common";
import { REFRESH_COOKIE } from "@xom/protocol";
import { AppError, authenticate, type Deps, type ErrorCode } from "@xom/services";
import type { Request, Response } from "express";
import type { z } from "zod";
import type { ApiConfig } from "./config.ts";
import { CONFIG, DEPS } from "./tokens.ts";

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

export const statusOf = (code: ErrorCode) => STATUS[code] ?? 400;

/** Validate with a protocol schema; failure becomes a 400 `validation_failed` with the zod issues. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  throw new AppError("validation_failed", "Dữ liệu gửi lên không hợp lệ.", {
    issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  });
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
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

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export const OAUTH_COOKIE = "xom_oauth";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF guard for every write, since the session cookie authenticates all endpoints. A write must come from the
 * web origin (browsers always send Origin on POST/PATCH/DELETE), or carry a Bearer token, which a cross-site page
 * cannot attach. A body must be JSON, so a plain HTML form never reaches a handler.
 */
export function writeGuard(webOrigin: string) {
  return (req: Request, res: Response, next: () => void) => {
    if (!WRITE_METHODS.has(req.method)) return next();
    const origin = req.headers.origin;
    const bearer = req.headers.authorization?.startsWith("Bearer ") ?? false;
    if (origin ? origin !== webOrigin : !bearer) {
      res.status(403).json({ error: { code: "forbidden", message: "Yêu cầu không đến từ Xóm." } });
      return;
    }
    const hasBody =
      Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (hasBody && !req.is("application/json")) {
      res.status(415).json({ error: { code: "bad_request", message: "Chỉ nhận JSON." } });
      return;
    }
    next();
  };
}

@Injectable()
export class Session {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  /** Session cookie or Bearer access token → user id, or null. */
  async optional(req: Request): Promise<string | null> {
    const auth = req.headers.authorization;
    const bearer = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    return authenticate(this.deps, { sessionToken: readCookie(req, REFRESH_COOKIE), bearer });
  }

  async require(req: Request): Promise<string> {
    const id = await this.optional(req);
    if (!id) throw new AppError("unauthenticated", "Bạn cần đăng nhập.");
    return id;
  }

  setSessionCookie(res: Response, token: string, expiresAt: Date) {
    // Path=/ (not /v1/auth) so the cookie also authenticates every other endpoint
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
  }

  clearSessionCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: "lax",
      path: "/",
    });
  }
}
