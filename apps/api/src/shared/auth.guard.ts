import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import type { LiveKitWebhook } from "@xom/adapters";
import type { Clock } from "@xom/core/ports/clock";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import { REFRESH_COOKIE } from "@xom/protocol";
import { forbidden, unauthenticated, verifyAccessToken } from "@xom/services";
import type { Request } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { CLOCK, CONFIG, DB, LIVEKIT_WEBHOOK, TOKEN_SIGNER } from "#src/config/tokens.ts";
import { readCookie } from "#src/shared/cookies.ts";
import { endpointOfRoute } from "#src/shared/route-endpoint.ts";

export const USER_ID = Symbol("userId");
export const VERIFIED_EGRESS = Symbol("verifiedEgress");
export type AuthedRequest = Request & {
  [USER_ID]?: string;
  [VERIFIED_EGRESS]?: Awaited<ReturnType<LiveKitWebhook>>;
};

function bearerOf(req: Request): string | null {
  const h = req.headers.authorization;
  if (h === undefined) return null;
  const m = /^Bearer ([^\s]+)$/i.exec(h);
  if (!m?.[1]) throw unauthenticated();
  return m[1];
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(TOKEN_SIGNER) private signer: TokenSigner,
    @Inject(LIVEKIT_WEBHOOK) private webhook: LiveKitWebhook | null,
    @Inject(CONFIG) private config: ApiConfig,
    @Inject(CLOCK) private clock: Clock,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return true;
    const endpoint = endpointOfRoute(context.getClass(), context.getHandler());
    if (!endpoint)
      throw new Error(`Route ${context.getClass().name}.${context.getHandler().name} is not in the contract`);
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    switch (endpoint.auth) {
      case "public":
        return true;
      case "signature": {
        if (
          endpoint.operationId !== "livekitWebhook" ||
          !this.webhook ||
          !Buffer.isBuffer(req.body) ||
          !req.headers.authorization
        )
          throw unauthenticated();
        try {
          const body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(req.body);
          req[VERIFIED_EGRESS] = await this.webhook(body, req.headers.authorization);
          req.body = JSON.parse(body);
        } catch {
          throw unauthenticated("Invalid webhook signature or payload.");
        }
        return true;
      }
      case "optional": {
        const token = bearerOf(req);
        if (token !== null)
          req[USER_ID] = await verifyAccessToken(
            { db: this.db, clock: this.clock, signer: this.signer },
            token,
          );
        return true;
      }
      case "user": {
        const token = bearerOf(req);
        if (token === null) throw unauthenticated();
        req[USER_ID] = await verifyAccessToken(
          { db: this.db, clock: this.clock, signer: this.signer },
          token,
        );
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

export const AuthUserId = createParamDecorator((_: unknown, ctx: ExecutionContext): string | null => {
  return ctx.switchToHttp().getRequest<AuthedRequest>()[USER_ID] ?? null;
});
