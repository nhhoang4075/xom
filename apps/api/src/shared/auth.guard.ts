import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import { REFRESH_COOKIE } from "@xom/protocol";
import { forbidden, unauthenticated, verifyAccessToken } from "@xom/services";
import type { Request } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG, DB, TOKEN_SIGNER } from "#src/config/tokens.ts";
import { readCookie } from "#src/shared/cookies.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

/** userId của người gọi mà {@link AuthGuard} gắn vào request (chỉ có khi đã kiểm AccessToken). */
export const USER_ID = Symbol("userId");
type AuthedRequest = Request & { [USER_ID]?: string };

/**
 * Lấy AccessToken từ header `Authorization: Bearer <token>`: không có header thì `null`; có mà sai dạng thì `unauthenticated`.
 * Chỉ đọc header, không bao giờ đọc cookie: endpoint Bearer không nhận cookie `xom_rt` (spec/05 §2).
 */
function bearerOf(req: Request): string | null {
  const h = req.headers.authorization;
  if (h === undefined) return null;
  const m = /^Bearer ([^\s]+)$/i.exec(h);
  if (!m?.[1]) throw unauthenticated();
  return m[1];
}

/**
 * Guard xác thực toàn cục, theo mức `auth` của endpoint trong contract `@xom/protocol` (spec/05 §2 "Mức xác thực"):
 * - `public`: không kiểm;
 * - `optional`: có `Authorization: Bearer` thì kiểm (sai/hết hạn thì 401), không có thì là khách;
 * - `user` (Bearer): bắt buộc AccessToken hợp lệ, không thì 401 `unauthenticated` (hết hạn: `token_expired`);
 * - `refresh` (cookie): header `Origin` phải đúng web của môi trường này (sai/thiếu: 403 `forbidden`, chống CSRF), và phải có cookie `xom_rt` (thiếu: 401).
 * Route không có trong contract hoặc mức chưa hỗ trợ (`signature`) thì ném lỗi: đóng khi không chắc.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(TOKEN_SIGNER) private signer: TokenSigner,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  /** Nest gọi trước mỗi handler; ném `AppError` để `ErrorFilter` trả `ErrorBody`. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return true;
    const endpoint = endpointOfRoute(context.getClass(), context.getHandler());
    if (!endpoint)
      throw new Error(`Route ${context.getClass().name}.${context.getHandler().name} is not in the contract`);
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    switch (endpoint.auth) {
      case "public":
        return true;
      case "optional": {
        const token = bearerOf(req);
        if (token !== null)
          req[USER_ID] = await verifyAccessToken({ db: this.db, signer: this.signer }, token);
        return true;
      }
      case "user": {
        const token = bearerOf(req);
        if (token === null) throw unauthenticated();
        req[USER_ID] = await verifyAccessToken({ db: this.db, signer: this.signer }, token);
        return true;
      }
      case "refresh":
        if (req.headers.origin !== this.config.webOrigin) throw forbidden("Yêu cầu không đến từ Xóm.");
        if (!readCookie(req, REFRESH_COOKIE)) throw unauthenticated();
        return true;
      default:
        throw new Error(`auth level "${endpoint.auth}" of ${endpoint.operationId} is not supported`);
    }
  }
}

/**
 * Tham số handler: userId do {@link AuthGuard} đã kiểm. Endpoint `user` luôn có (`string`); endpoint `optional` là `null` khi khách gọi.
 */
export const AuthUserId = createParamDecorator((_: unknown, ctx: ExecutionContext): string | null => {
  return ctx.switchToHttp().getRequest<AuthedRequest>()[USER_ID] ?? null;
});
