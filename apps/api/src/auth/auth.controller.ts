import { Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import { REFRESH_COOKIE } from "@xom/protocol";
import {
  AppError,
  consumeMagicLink,
  finishGoogleLogin,
  logout,
  refreshSession,
  requestMagicLink,
  type ServiceConfig,
  startGoogleLogin,
} from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import {
  CLOCK,
  CONFIG,
  DB,
  IDENTITY,
  IDS,
  MAILER,
  SERVICE_CONFIG,
  TOKEN_SIGNER,
} from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";
import { clearRefreshCookie, readCookie, setRefreshCookie } from "#src/shared/cookies.ts";

/** Hằng số: tên cookie tạm giữ `nonce` trong luồng đăng nhập Google (`/auth/google/start` đặt, `/auth/google/callback` đọc rồi xoá; sống 10 phút). */
export const OAUTH_COOKIE = "xom_oauth";

/** Controller `/v1/auth`: đăng nhập bằng email magic link hoặc Google, làm mới phiên, đăng xuất (spec/05 §2, §8 nhóm auth). */
@Controller("auth")
export class AuthController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(MAILER) private mailer: Mailer,
    @Inject(IDENTITY) private identity: IdentityProvider,
    @Inject(TOKEN_SIGNER) private signer: TokenSigner,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  /** `POST /auth/email/start`: gửi magic link tới email. Luôn trả 202 để không ai dò được địa chỉ có tồn tại, kể cả khi vượt giới hạn theo địa chỉ (lúc đó không gửi thêm thư). */
  @Post("email/start")
  @HttpCode(202)
  async startEmail(@Req() req: Request) {
    const body = contract("startEmailLogin").body(req.body);
    // TODO(HumanCheck): verify body.humanCheckToken (Turnstile) once the port exists
    // over the per-address limit: still 202 so nobody can probe addresses, but no more mail goes out
    await requestMagicLink(
      { db: this.db, clock: this.clock, ids: this.ids, mailer: this.mailer, config: this.serviceConfig },
      body,
    );
  }

  /** `POST /auth/email/verify`: đổi token trong magic link lấy phiên; đặt cookie RefreshToken và trả `AuthResult` (AccessToken và người dùng). */
  @Post("email/verify")
  @HttpCode(200)
  async verifyEmail(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token } = contract("verifyEmailLogin").body(req.body);
    const out = await consumeMagicLink(
      { db: this.db, clock: this.clock, ids: this.ids, config: this.serviceConfig, signer: this.signer },
      { token, userAgent: req.headers["user-agent"] },
    );
    setRefreshCookie(res, out.session.token, out.session.expiresAt);
    return contract("verifyEmailLogin").response({
      ...out.auth,
      redirectPath: out.redirectPath,
    });
  }

  /** `GET /auth/google/start`: bắt đầu đăng nhập Google. Lưu `nonce` vào cookie {@link OAUTH_COOKIE} rồi chuyển hướng 302 sang Google. */
  @Get("google/start")
  async startGoogle(@Req() req: Request, @Res() res: Response) {
    const q = contract("startGoogleLogin").query(req.query);
    const { url, nonce } = await startGoogleLogin(
      { ids: this.ids, signer: this.signer, identity: this.identity, config: this.serviceConfig },
      q,
    );
    res.cookie(OAUTH_COOKIE, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: "lax", // the callback is a top-level navigation from Google, Lax cookies are sent
      path: "/v1/auth/google",
      maxAge: 600_000,
    });
    res.redirect(302, url);
  }

  /** `GET /auth/google/callback`: Google gọi lại sau khi người dùng đồng ý. Thành công thì đặt cookie RefreshToken và chuyển hướng về web (web gọi `/auth/refresh` lúc tải trang để lấy AccessToken); lỗi thì chuyển về `/login?error=<mã>` vì đây là điều hướng trình duyệt, không phải JSON. */
  @Get("google/callback")
  async finishGoogle(@Req() req: Request, @Res() res: Response) {
    res.clearCookie(OAUTH_COOKIE, { httpOnly: true, secure: true, sameSite: "lax", path: "/v1/auth/google" });
    try {
      const q = contract("finishGoogleLogin").query(req.query);
      const out = await finishGoogleLogin(
        {
          db: this.db,
          clock: this.clock,
          ids: this.ids,
          config: this.serviceConfig,
          signer: this.signer,
          identity: this.identity,
        },
        {
          ...q,
          nonce: readCookie(req, OAUTH_COOKIE),
          userAgent: req.headers["user-agent"],
        },
      );
      setRefreshCookie(res, out.session.token, out.session.expiresAt);
      res.redirect(302, new URL(out.redirectPath ?? "/", this.config.webOrigin).toString());
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      // a browser navigation: send the person back to the web with a reason instead of JSON
      res.redirect(
        302,
        new URL(`/login?error=${encodeURIComponent(e.code)}`, this.config.webOrigin).toString(),
      );
    }
  }

  /**
   * `POST /auth/refresh` (mức cookie): xoay cookie RefreshToken và cấp AccessToken mới. `AuthGuard` đã kiểm `Origin` (403) và có cookie (401).
   * Dùng lại token vừa xoay trong ân hạn thì nhận lại đúng token kế tiếp; quá ân hạn thì cả chuỗi bị thu hồi (spec/05 §2).
   */
  @Post("refresh")
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req, REFRESH_COOKIE);
    if (!token) throw new AppError("unauthenticated", "Bạn cần đăng nhập.");
    const { session, auth } = await refreshSession(
      { db: this.db, clock: this.clock, ids: this.ids, config: this.serviceConfig, signer: this.signer },
      token,
      req.headers["user-agent"],
    );
    setRefreshCookie(res, session.token, session.expiresAt);
    return contract("refreshToken").response(auth);
  }

  /** `POST /auth/logout` (mức cookie): thu hồi cả chuỗi RefreshToken và xoá cookie; trả 204. `AuthGuard` đã kiểm `Origin` và có cookie. */
  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await logout({ db: this.db, clock: this.clock }, readCookie(req, REFRESH_COOKIE));
    clearRefreshCookie(res);
  }
}
