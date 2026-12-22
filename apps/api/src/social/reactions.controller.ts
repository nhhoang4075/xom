import { Controller, Delete, HttpCode, Inject, Put, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import { addReaction, removeReaction } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ReactionsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
  ) {}

  @Put("reactions")
  @HttpCode(204)
  async add(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("addReaction").body(req.body ?? {});
    await addReaction(
      { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
      userId,
      body,
    );
  }

  @Delete("reactions")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() userId: string) {
    await removeReaction({ db: this.db }, userId, contract("removeReaction").query(req.query));
  }
}
