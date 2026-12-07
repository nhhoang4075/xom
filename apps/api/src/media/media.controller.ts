import { Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { MediaProvider } from "@xom/core/ports/media";
import type { Db } from "@xom/db";
import { createMediaToken } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, MEDIA } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class MediaController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(MEDIA) private media: MediaProvider,
  ) {}

  @Post("spaces/:spaceId/media-tokens")
  @HttpCode(201)
  async createToken(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("createMediaToken").params(req.params);
    const body = contract("createMediaToken").body(req.body);
    return contract("createMediaToken").response(
      await createMediaToken({ db: this.db, clock: this.clock, media: this.media }, userId, spaceId, body),
    );
  }
}
