import { Controller, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import type {
  ConnectionTokenResponse,
  Me,
  UpdateMeRequest,
  UpdateUserSettingsRequest,
  UserSettings,
} from "@xom/protocol";
import {
  getMe,
  getUserSettings,
  issueConnectionToken,
  listMySpaces,
  type ServiceConfig,
  updateMe,
  updateUserSettings,
} from "@xom/services";
import type { Request } from "express";
import type { z } from "zod";
import { CLOCK, DB, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";
import { Session } from "#src/shared/session.ts";

/** Controller của người đang đăng nhập: hồ sơ, danh sách xóm của tôi và cấp connection token để mở WebSocket tới world (spec/05 §8 nhóm me). */
@Controller()
export class MeController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(Session) private session: Session,
  ) {}

  /** `GET /me`: hồ sơ của người đang đăng nhập. */
  @Get("me")
  async me(@Req() req: Request) {
    return contract("getMe").response<Me>(await getMe({ db: this.db }, await this.session.require(req)));
  }

  /** `PATCH /me`: sửa một phần hồ sơ (tên hiển thị, handle...). */
  @Patch("me")
  async update(@Req() req: Request) {
    const userId = await this.session.require(req);
    const body = contract("updateMe").body<z.output<typeof UpdateMeRequest>>(req.body);
    return contract("updateMe").response<Me>(await updateMe({ db: this.db }, userId, body));
  }

  /** `GET /me/settings`: cài đặt tài khoản (đã trộn mặc định). */
  @Get("me/settings")
  async getSettings(@Req() req: Request) {
    const userId = await this.session.require(req);
    return contract("getMySettings").response<UserSettings>(await getUserSettings({ db: this.db }, userId));
  }

  /** `PATCH /me/settings`: sửa một phần cài đặt tài khoản (deep merge). */
  @Patch("me/settings")
  async updateSettings(@Req() req: Request) {
    const userId = await this.session.require(req);
    const body = contract("updateMySettings").body<z.output<typeof UpdateUserSettingsRequest>>(req.body);
    return contract("updateMySettings").response<UserSettings>(
      await updateUserSettings({ db: this.db, clock: this.clock }, userId, body),
    );
  }

  /** `GET /me/spaces`: các xóm mà tôi là thành viên. */
  @Get("me/spaces")
  async mySpaces(@Req() req: Request) {
    const out = await listMySpaces({ db: this.db }, await this.session.require(req));
    return contract("listMySpaces").response(out);
  }

  /** `POST /connection-tokens {spaceId}`: cấp `ConnectionToken` dùng một lần, ngắn hạn, để client mở WebSocket tới world cho xóm đó (spec/04 §2, spec/05 §2). */
  @Post("connection-tokens")
  @HttpCode(201)
  async connectionToken(@Req() req: Request) {
    const userId = await this.session.require(req);
    const { spaceId } = contract("createConnectionToken").body<{ spaceId: string }>(req.body);
    return contract("createConnectionToken").response<ConnectionTokenResponse>(
      await issueConnectionToken(
        { db: this.db, clock: this.clock, ids: this.ids, config: this.serviceConfig },
        userId,
        spaceId,
      ),
    );
  }
}
