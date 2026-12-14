import { Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { MediaProvider } from "@xom/core/ports/media";
import type { Db } from "@xom/db";
import { createMediaToken, publishRecordingEnded } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, MEDIA } from "#src/config/tokens.ts";
import { type AuthedRequest, AuthUserId, VERIFIED_EGRESS } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class MediaController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(MEDIA) private media: MediaProvider,
  ) {}

  @Post("webhooks/livekit")
  @HttpCode(204)
  async webhook(@Req() req: AuthedRequest) {
    contract("livekitWebhook").body(req.body);
    const report = req[VERIFIED_EGRESS];
    if (report)
      await publishRecordingEnded({ db: this.db, clock: this.clock, eventBus: this.eventBus }, report);
  }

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
