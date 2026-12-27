import { Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { HumanCheck } from "@xom/core/ports/human-check";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import { REFRESH_COOKIE } from "@xom/protocol";
import {
  AppError,
  assertHuman,
  consumeMagicLink,
  enterAsGuest,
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
  HUMAN_CHECK,
  IDENTITY,
  IDS,
  MAILER,
  SERVICE_CONFIG,
  TOKEN_SIGNER,
} from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";
import { clearRefreshCookie, readCookie, setRefreshCookie } from "#src/shared/cookies.ts";

export const OAUTH_COOKIE = "xom_oauth";

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(MAILER) private mailer: Mailer,
    @Inject(HUMAN_CHECK) private humanCheck: HumanCheck,
    @Inject(IDENTITY) private identity: IdentityProvider,
    @Inject(TOKEN_SIGNER) private signer: TokenSigner,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(CONFIG) private config: ApiConfig,
  ) {}

  @Post("guest")
  @HttpCode(200)
  async guest(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const body = contract("enterAsGuest").body(req.body);
    const out = await enterAsGuest(
      { db: this.db, clock: this.clock, ids: this.ids, config: this.serviceConfig, signer: this.signer },
      body,
      req.headers["user-agent"],
    );
    setRefreshCookie(res, out.session.token, out.session.expiresAt);
    return contract("enterAsGuest").response(out.auth);
  }

  @Post("email/start")
  @HttpCode(202)
  async startEmail(@Req() req: Request) {
    await assertHuman({ humanCheck: this.humanCheck }, req.body?.humanCheckToken);
    const body = contract("startEmailLogin").body(req.body);
    await requestMagicLink(
      { db: this.db, clock: this.clock, ids: this.ids, mailer: this.mailer, config: this.serviceConfig },
      body,
    );
  }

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
      sameSite: "lax",
      path: "/v1/auth/google",
      maxAge: 600_000,
    });
    res.redirect(302, url);
  }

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
    const { session, auth } = await refreshSession(
      { db: this.db, clock: this.clock, ids: this.ids, config: this.serviceConfig, signer: this.signer },
      token,
      req.headers["user-agent"],
    );
    setRefreshCookie(res, session.token, session.expiresAt);
    return contract("refreshToken").response(auth);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await logout({ db: this.db, clock: this.clock }, readCookie(req, REFRESH_COOKIE));
    clearRefreshCookie(res);
  }
}
