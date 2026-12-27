import { Controller, Delete, Get, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import { banMember, listSpaceBans, type ServiceConfig, unbanMember } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class BansController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/bans")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listSpaceBans").params(req.params);
    const query = contract("listSpaceBans").query(req.query);
    return contract("listSpaceBans").response(
      await listSpaceBans({ db: this.db, config: this.serviceConfig }, actor, spaceId, query),
    );
  }

  @Post("spaces/:spaceId/bans")
  @HttpCode(204)
  async ban(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("banMember").params(req.params);
    const body = contract("banMember").body(req.body ?? {});
    await banMember(
      { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
      actor,
      spaceId,
      body,
    );
  }

  @Delete("spaces/:spaceId/bans/:userId")
  @HttpCode(204)
  async unban(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId, userId } = contract("unbanMember").params(req.params);
    await unbanMember({ db: this.db }, actor, spaceId, userId);
  }
}
