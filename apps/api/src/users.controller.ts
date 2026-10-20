import { Controller, Get, Inject, Param, Req } from "@nestjs/common";
import type { Profile } from "@xom/protocol";
import { type Deps, getProfile } from "@xom/services";
import type { Request } from "express";
import { contract } from "./contract.ts";
import { Session } from "./http.ts";
import { DEPS } from "./tokens.ts";

/** Controller người dùng: hồ sơ công khai (spec/05 §8 nhóm users). */
@Controller()
export class UsersController {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(Session) private session: Session,
  ) {}

  /** `GET /users/:handle`: hồ sơ công khai theo handle. Xác thực tuỳ chọn. */
  @Get("users/:handle")
  async profile(@Req() req: Request, @Param("handle") handle: string) {
    const { handle: validHandle } = contract("getProfile").params<{ handle: string }>({ handle });
    const viewerUserId = await this.session.optional(req);
    return contract("getProfile").response<Profile>(await getProfile(this.deps, validHandle, viewerUserId));
  }
}
