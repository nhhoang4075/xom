import { Controller, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import {
  type ConnectionTokenResponse,
  type Deps,
  getMe,
  issueConnectionToken,
  listMySpaces,
  type Me,
  type UpdateMeRequest,
  updateMe,
} from "@xom/services";
import type { Request } from "express";
import { contract } from "./contract.ts";
import { Session } from "./http.ts";
import { DEPS } from "./tokens.ts";

@Controller()
export class MeController {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(Session) private session: Session,
  ) {}

  @Get("me")
  async me(@Req() req: Request) {
    return contract("getMe").response<Me>(await getMe(this.deps, await this.session.require(req)));
  }

  @Patch("me")
  async update(@Req() req: Request) {
    const userId = await this.session.require(req);
    const body = contract("updateMe").body<UpdateMeRequest>(req.body);
    return contract("updateMe").response<Me>(await updateMe(this.deps, userId, body));
  }

  @Get("me/spaces")
  async mySpaces(@Req() req: Request) {
    const out = await listMySpaces(this.deps, await this.session.require(req));
    return contract("listMySpaces").response(out);
  }

  @Post("connection-tokens")
  @HttpCode(201)
  async connectionToken(@Req() req: Request) {
    const userId = await this.session.require(req);
    const { spaceId } = contract("createConnectionToken").body<{ spaceId: string }>(req.body);
    return contract("createConnectionToken").response<ConnectionTokenResponse>(
      await issueConnectionToken(this.deps, userId, spaceId),
    );
  }
}
