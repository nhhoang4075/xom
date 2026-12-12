import { Controller, Get, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Db } from "@xom/db";
import { IDEMPOTENCY_HEADER } from "@xom/protocol";
import { contributeToFund, getFund, listFundLedger, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class EconomyController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/fund")
  async fund(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("getFund").params(req.params);
    return contract("getFund").response(await getFund({ db: this.db }, userId, spaceId));
  }

  @Get("spaces/:spaceId/ledger")
  async fundLedger(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("listFundLedger").params(req.params);
    const query = contract("listFundLedger").query(req.query);
    return contract("listFundLedger").response(
      await listFundLedger({ db: this.db, config: this.serviceConfig }, userId, spaceId, query),
    );
  }

  @Post("spaces/:spaceId/fund/contributions")
  @HttpCode(201)
  async contribute(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("contributeToFund").params(req.params);
    const body = contract("contributeToFund").body(req.body);
    const idempotencyKey = req.header(IDEMPOTENCY_HEADER) ?? "";
    return contract("contributeToFund").response(
      await contributeToFund({ db: this.db }, userId, spaceId, {
        amount: body.amount,
        idempotencyKey,
      }),
    );
  }
}
