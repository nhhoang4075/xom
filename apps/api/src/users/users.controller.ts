import { Controller, Get, Inject, Param } from "@nestjs/common";
import type { Db } from "@xom/db";
import { getProfile } from "@xom/services";
import { DB } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

/** Controller người dùng: hồ sơ công khai (spec/05 §8 nhóm users). */
@Controller()
export class UsersController {
  constructor(@Inject(DB) private db: Db) {}

  /** `GET /users/:handle`: hồ sơ công khai theo handle. Xác thực tuỳ chọn. */
  @Get("users/:handle")
  async profile(@AuthUserId() viewerUserId: string | null, @Param("handle") handle: string) {
    const { handle: validHandle } = contract("getProfile").params({ handle });
    return contract("getProfile").response(await getProfile({ db: this.db }, validHandle, viewerUserId));
  }
}
