import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { Db } from "@xom/db";
import { listSpaceReports, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ReportsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private config: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/reports")
  async list(@Req() req: Request, @AuthUserId() actorId: string) {
    const { spaceId } = contract("listSpaceReports").params(req.params);
    const query = contract("listSpaceReports").query(req.query);
    return contract("listSpaceReports").response(
      await listSpaceReports({ db: this.db, config: this.config }, actorId, spaceId, query),
    );
  }
}
