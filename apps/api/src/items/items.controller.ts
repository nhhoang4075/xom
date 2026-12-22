import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { Db } from "@xom/db";
import { getItem, listItems, listSpaceItems, listSpacePurchases, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ItemsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("items")
  async list(@Req() req: Request) {
    const query = contract("listItems").query(req.query);
    return contract("listItems").response(await listItems({ db: this.db }, { kind: query.kind }));
  }

  @Get("items/:itemKey")
  async getOne(@Req() req: Request) {
    const { itemKey } = contract("getItem").params(req.params);
    return contract("getItem").response(await getItem({ db: this.db }, itemKey));
  }

  @Get("spaces/:spaceId/items")
  async spaceItems(@AuthUserId() userId: string, @Req() req: Request) {
    const { spaceId } = contract("listSpaceItems").params(req.params);
    const query = contract("listSpaceItems").query(req.query);
    return contract("listSpaceItems").response(
      await listSpaceItems({ db: this.db }, userId, spaceId, { stored: query.stored }),
    );
  }

  @Get("spaces/:spaceId/purchases")
  async spacePurchases(@AuthUserId() userId: string, @Req() req: Request) {
    const { spaceId } = contract("listSpacePurchases").params(req.params);
    const query = contract("listSpacePurchases").query(req.query);
    return contract("listSpacePurchases").response(
      await listSpacePurchases({ db: this.db, config: this.serviceConfig }, userId, spaceId, {
        cursor: query.cursor,
        limit: query.limit,
      }),
    );
  }
}
