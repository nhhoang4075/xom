import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { Db } from "@xom/db";
import { getRecapDraft, listMyRecapDrafts, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class RecapsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("me/recaps")
  async mine(@Req() req: Request, @AuthUserId() userId: string) {
    const query = contract("listMyRecapDrafts").query(req.query);
    return contract("listMyRecapDrafts").response(
      await listMyRecapDrafts({ db: this.db, clock: this.clock, config: this.serviceConfig }, userId, query),
    );
  }

  @Get("recap-drafts/:sourceKind/:sourceId")
  async read(@Req() req: Request, @AuthUserId() userId: string) {
    const { sourceKind, sourceId } = contract("getRecapDraft").params(req.params);
    return contract("getRecapDraft").response(
      await getRecapDraft({ db: this.db, clock: this.clock }, userId, { kind: sourceKind, id: sourceId }),
    );
  }
}
