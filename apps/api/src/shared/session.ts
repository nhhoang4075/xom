import { Inject, Injectable } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import { REFRESH_COOKIE } from "@xom/protocol";
import { AppError, authenticate } from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { CLOCK, CONFIG, DB, TOKEN_SIGNER } from "#src/config/tokens.ts";
import { clearSessionCookie, readCookie, setSessionCookie } from "#src/shared/cookies.ts";

/** Dịch vụ xác thực request: lấy userId từ cookie phiên hoặc Bearer access token, và đặt/xoá cookie phiên (`xom_rt`). */
@Injectable()
export class Session {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(TOKEN_SIGNER) private signer: TokenSigner,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  /** User id của request từ cookie phiên hoặc Bearer access token, hoặc `null` nếu chưa đăng nhập (dùng cho endpoint xác thực "tuỳ chọn"). */
  async optional(req: Request): Promise<string | null> {
    const auth = req.headers.authorization;
    const bearer = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    return authenticate(
      { db: this.db, clock: this.clock, signer: this.signer },
      { sessionToken: readCookie(req, REFRESH_COOKIE), bearer },
    );
  }

  /** Như {@link Session.optional} nhưng bắt buộc đăng nhập: chưa thì ném `unauthenticated` (401). */
  async require(req: Request): Promise<string> {
    const id = await this.optional(req);
    if (!id) throw new AppError("unauthenticated", "Bạn cần đăng nhập.");
    return id;
  }

  /** Đặt cookie phiên (xem {@link setSessionCookie}). */
  setSessionCookie(res: Response, token: string, expiresAt: Date) {
    setSessionCookie(res, this.config.cookieSecure, token, expiresAt);
  }

  /** Xoá cookie phiên (đăng xuất). */
  clearSessionCookie(res: Response) {
    clearSessionCookie(res, this.config.cookieSecure);
  }
}
