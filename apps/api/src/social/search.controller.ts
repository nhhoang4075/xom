import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { Db } from "@xom/db";
import { type ServiceConfig, search } from "@xom/services";
import type { Request } from "express";
import { DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class SearchController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("search")
  async find(@Req() req: Request) {
    return search({ db: this.db, config: this.serviceConfig }, contract("search").query(req.query));
  }
}
