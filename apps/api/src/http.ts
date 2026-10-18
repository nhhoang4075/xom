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

/** Kiểm tra dữ liệu bằng schema zod của protocol; sai thì ném `validation_failed` (HTTP 400) kèm danh sách lỗi `issues` (đường dẫn và thông điệp). */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  throw new AppError("validation_failed", "Dữ liệu gửi lên không hợp lệ.", {
    issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  });
}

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

/** Đọc giá trị cookie `name` từ header `Cookie` của request; trả `null` nếu không có hoặc không giải mã được. */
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

/** Hằng số: tên cookie tạm giữ `nonce` trong luồng đăng nhập Google (`/auth/google/start` đặt, `/auth/google/callback` đọc rồi xoá; sống 10 phút). */
export const OAUTH_COOKIE = "xom_oauth";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Middleware chống CSRF cho mọi request ghi (POST/PUT/PATCH/DELETE), vì cookie phiên xác thực cả mọi endpoint.
 * Request ghi phải đến từ origin web (trình duyệt luôn gửi `Origin`) hoặc mang Bearer token (trang khác không gắn được). Body phải là JSON để form HTML thường không chạm được handler. Sai thì trả 403 hoặc 415.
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

/** Dịch vụ xác thực request: lấy userId từ cookie phiên hoặc Bearer access token, và đặt/xoá cookie phiên (`xom_rt`). */
@Injectable()
export class Session {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  /** User id của request từ cookie phiên hoặc Bearer access token, hoặc `null` nếu chưa đăng nhập (dùng cho endpoint xác thực "tuỳ chọn"). */
  async optional(req: Request): Promise<string | null> {
    const auth = req.headers.authorization;
    const bearer = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    return authenticate(this.deps, { sessionToken: readCookie(req, REFRESH_COOKIE), bearer });
  }

  /** Như {@link Session.optional} nhưng bắt buộc đăng nhập: chưa thì ném `unauthenticated` (401). */
  async require(req: Request): Promise<string> {
    const id = await this.optional(req);
    if (!id) throw new AppError("unauthenticated", "Bạn cần đăng nhập.");
    return id;
  }

  /** Đặt cookie phiên `httpOnly`, `SameSite=Lax`, `Path=/` (để xác thực cả các endpoint khác), hết hạn vào `expiresAt`. */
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

  /** Xoá cookie phiên (đăng xuất). */
  clearSessionCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: "lax",
      path: "/",
    });
  }
}
