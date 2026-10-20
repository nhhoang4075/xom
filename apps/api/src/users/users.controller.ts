import { Controller, Get, Inject, Param, Req } from "@nestjs/common";
import type { Db } from "@xom/db";
import type { Profile } from "@xom/protocol";
import { getProfile } from "@xom/services";
import type { Request } from "express";
import { DB } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";
import { Session } from "#src/shared/session.ts";

/** Controller người dùng: hồ sơ công khai (spec/05 §8 nhóm users). */
@Controller()
export class UsersController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(Session) private session: Session,
  ) {}

  /** `GET /users/:handle`: hồ sơ công khai theo handle. Xác thực tuỳ chọn. */
  @Get("users/:handle")
  async profile(@Req() req: Request, @Param("handle") handle: string) {
    const { handle: validHandle } = contract("getProfile").params<{ handle: string }>({ handle });
    const viewerUserId = await this.session.optional(req);
    return contract("getProfile").response<Profile>(
      await getProfile({ db: this.db }, validHandle, viewerUserId),
    );
  }
}
