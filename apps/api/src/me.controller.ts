import { Controller, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import type {
  ConnectionTokenResponse,
  Me,
  UpdateMeRequest,
  UpdateUserSettingsRequest,
  UserSettings,
} from "@xom/protocol";
import {
  type Deps,
  getMe,
  getUserSettings,
  issueConnectionToken,
  listMySpaces,
  updateMe,
  updateUserSettings,
} from "@xom/services";
import type { Request } from "express";
import type { z } from "zod";
import { contract } from "./contract.ts";
import { Session } from "./http.ts";
import { DEPS } from "./tokens.ts";

/** Controller của người đang đăng nhập: hồ sơ, danh sách xóm của tôi và cấp connection token để mở WebSocket tới world (spec/05 §8 nhóm me). */
@Controller()
export class MeController {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(Session) private session: Session,
  ) {}

  /** `GET /me`: hồ sơ của người đang đăng nhập. */
  @Get("me")
  async me(@Req() req: Request) {
    return contract("getMe").response<Me>(await getMe(this.deps, await this.session.require(req)));
  }

  /** `PATCH /me`: sửa một phần hồ sơ (tên hiển thị, handle...). */
  @Patch("me")
  async update(@Req() req: Request) {
    const userId = await this.session.require(req);
    const body = contract("updateMe").body<z.output<typeof UpdateMeRequest>>(req.body);
    return contract("updateMe").response<Me>(await updateMe(this.deps, userId, body));
  }

  /** `GET /me/settings`: cài đặt tài khoản (đã trộn mặc định). */
  @Get("me/settings")
  async getSettings(@Req() req: Request) {
    const userId = await this.session.require(req);
    return contract("getMySettings").response<UserSettings>(await getUserSettings(this.deps, userId));
  }

  /** `PATCH /me/settings`: sửa một phần cài đặt tài khoản (deep merge). */
  @Patch("me/settings")
  async updateSettings(@Req() req: Request) {
    const userId = await this.session.require(req);
    const body = contract("updateMySettings").body<z.output<typeof UpdateUserSettingsRequest>>(req.body);
    return contract("updateMySettings").response<UserSettings>(
      await updateUserSettings(this.deps, userId, body),
    );
  }

  /** `GET /me/spaces`: các xóm mà tôi là thành viên. */
  @Get("me/spaces")
  async mySpaces(@Req() req: Request) {
    const out = await listMySpaces(this.deps, await this.session.require(req));
    return contract("listMySpaces").response(out);
  }

  /** `POST /connection-tokens {spaceId}`: cấp `ConnectionToken` dùng một lần, ngắn hạn, để client mở WebSocket tới world cho xóm đó (spec/04 §2, spec/05 §2). */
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
