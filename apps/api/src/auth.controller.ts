import { Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from "@nestjs/common";
import { REFRESH_COOKIE } from "@xom/protocol";
import {
  AppError,
  type AuthResult,
  consumeMagicLink,
  countRecentMagicLinks,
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

const MAGIC_LINKS_PER_HOUR = 5;

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(CONFIG) private config: ApiConfig,
    @Inject(Session) private session: Session,
  ) {}

  @Post("email/start")
  @HttpCode(202)
  async startEmail(@Req() req: Request) {
    const body = contract("startEmailLogin").body<{ email: string; redirectPath?: string }>(req.body);
    // TODO(HumanCheck): verify body.humanCheckToken (Turnstile) once the port exists
    const since = new Date(this.deps.clock.now().getTime() - 3600_000);
    // over the limit: still 202 so nobody can probe addresses, but no more mail goes out
    if ((await countRecentMagicLinks(this.deps, body.email, since)) < MAGIC_LINKS_PER_HOUR)
      await requestMagicLink(this.deps, body);
  }

  @Post("email/verify")
  @HttpCode(200)
  async verifyEmail(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token } = contract("verifyEmailLogin").body<{ token: string }>(req.body);
    const out = await consumeMagicLink(this.deps, { token, userAgent: req.headers["user-agent"] });
    this.session.setSessionCookie(res, out.session.token, out.session.expiresAt);
    return contract("verifyEmailLogin").response<AuthResult>(out.auth);
  }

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

  @Post("refresh")
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookie(req, REFRESH_COOKIE);
    if (!token) throw new AppError("unauthenticated", "Bạn cần đăng nhập.");
    const { session, auth } = await refreshSession(this.deps, token, req.headers["user-agent"]);
    this.session.setSessionCookie(res, session.token, session.expiresAt);
    return contract("refreshToken").response<AuthResult>(auth);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await logout(this.deps, readCookie(req, REFRESH_COOKIE));
    this.session.clearSessionCookie(res);
  }
}
