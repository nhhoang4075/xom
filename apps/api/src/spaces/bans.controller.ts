import { Controller, Delete, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import { banMember, unbanMember } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class BansController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(CLOCK) private clock: Clock,
  ) {}

  @Post("spaces/:spaceId/bans")
  @HttpCode(204)
  async ban(@Req() req: Request, @AuthUserId() actorId: string) {
    const { spaceId } = contract("banMember").params(req.params);
    const input = contract("banMember").body(req.body);
    await banMember(
      { db: this.db, eventBus: this.eventBus, ids: this.ids, clock: this.clock },
      actorId,
      spaceId,
      input,
    );
  }

  @Delete("spaces/:spaceId/bans/:userId")
  @HttpCode(204)
  async unban(@Req() req: Request, @AuthUserId() actorId: string) {
    const { spaceId, userId } = contract("unbanMember").params(req.params);
    await unbanMember({ db: this.db }, actorId, spaceId, userId);
  }
}
