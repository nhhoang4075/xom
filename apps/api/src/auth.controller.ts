import { Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import { REFRESH_COOKIE } from "@xom/protocol";
import {
  AppError,
  type AuthResult,
  consumeMagicLink,
  type Deps,
  finishGoogleLogin,
  logout,
  refreshSession,
  requestMagicLink,
  startGoogleLogin,
} from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "./config.ts";
import { contract } from "./contract.ts";
import { OAUTH_COOKIE, readCookie, Session } from "./http.ts";
import { CONFIG, DEPS } from "./tokens.ts";

/** Controller `/v1/auth`: đăng nhập bằng email magic link hoặc Google, làm mới phiên, đăng xuất (spec/05 §2, §8 nhóm auth). */
@Controller("auth")
export class AuthController {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(CONFIG) private config: ApiConfig,
    @Inject(Session) private session: Session,
  ) {}

  /** `POST /auth/email/start`: gửi magic link tới email. Luôn trả 202 để không ai dò được địa chỉ có tồn tại, kể cả khi vượt giới hạn theo địa chỉ (lúc đó không gửi thêm thư). */
  @Post("email/start")
  @HttpCode(202)
  async startEmail(@Req() req: Request) {
    const body = contract("startEmailLogin").body<{ email: string; redirectPath?: string }>(req.body);
    // TODO(HumanCheck): verify body.humanCheckToken (Turnstile) once the port exists
    // over the per-address limit: still 202 so nobody can probe addresses, but no more mail goes out
    await requestMagicLink(this.deps, body);
  }

  /** `POST /auth/email/verify`: đổi token trong magic link lấy phiên; đặt cookie phiên và trả `AuthResult` (access token và người dùng). */
  @Post("email/verify")
  @HttpCode(200)
  async verifyEmail(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token } = contract("verifyEmailLogin").body<{ token: string }>(req.body);
    const out = await consumeMagicLink(this.deps, { token, userAgent: req.headers["user-agent"] });
    this.session.setSessionCookie(res, out.session.token, out.session.expiresAt);
    return contract("verifyEmailLogin").response<AuthResult & { redirectPath: string | null }>({
      ...out.auth,
      redirectPath: out.redirectPath,
    });
  }

  /** `GET /auth/google/start`: bắt đầu đăng nhập Google. Lưu `nonce` vào cookie {@link OAUTH_COOKIE} rồi chuyển hướng 302 sang Google. */
  @Get("google/start")
  async startGoogle(@Req() req: Request, @Res() res: Response) {
    const q = contract("startGoogleLogin").query<{ redirectPath?: string }>(req.query);
    const { url, nonce } = await startGoogleLogin(this.deps, q);
    res.cookie(OAUTH_COOKIE, nonce, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: "lax", // the callback is a top-level navigation from Google, Lax cookies are sent
      path: "/v1/auth/google",
      maxAge: 600_000,
    });
    res.redirect(302, url);
  }

  /** `GET /auth/google/callback`: Google gọi lại sau khi người dùng đồng ý. Thành công thì đặt cookie phiên và chuyển hướng về web; lỗi thì chuyển về `/login?error=<mã>` vì đây là điều hướng trình duyệt, không phải JSON. */
  @Get("google/callback")
  async finishGoogle(@Req() req: Request, @Res() res: Response) {
    res.clearCookie(OAUTH_COOKIE, { path: "/v1/auth/google" });
    try {
      const q = contract("finishGoogleLogin").query<{ code: string; state: string }>(req.query);
      const out = await finishGoogleLogin(this.deps, {
        ...q,
        nonce: readCookie(req, OAUTH_COOKIE),
        userAgent: req.headers["user-agent"],
      });
      this.session.setSessionCookie(res, out.session.token, out.session.expiresAt);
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

  /** `POST /auth/refresh`: dùng cookie phiên để cấp lại access token (và cookie phiên mới); thiếu cookie thì 401. */
  @Post("refresh")
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req, REFRESH_COOKIE);
    if (!token) throw new AppError("unauthenticated", "Bạn cần đăng nhập.");
    const { session, auth } = await refreshSession(this.deps, token, req.headers["user-agent"]);
    this.session.setSessionCookie(res, session.token, session.expiresAt);
    return contract("refreshToken").response<AuthResult>(auth);
  }

  /** `POST /auth/logout`: thu hồi phiên và xoá cookie; trả 204. */
  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await logout(this.deps, readCookie(req, REFRESH_COOKIE));
    this.session.clearSessionCookie(res);
  }
}
