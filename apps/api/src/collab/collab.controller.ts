import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { Db } from "@xom/db";
import { listCollabDocs, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class CollabController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/collab-docs")
  async docs(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("listCollabDocs").params(req.params);
    const query = contract("listCollabDocs").query(req.query);
    const out = await listCollabDocs({ db: this.db, config: this.serviceConfig }, userId, spaceId, query);
    return contract("listCollabDocs").response(out);
  }
}
