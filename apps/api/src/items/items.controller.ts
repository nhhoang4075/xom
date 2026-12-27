import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Req, Res } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import { IDEMPOTENCY_HEADER } from "@xom/protocol";
import {
  cancelVote,
  castBallot,
  getItem,
  getVote,
  listItems,
  listSpaceItems,
  listSpacePurchases,
  listVotes,
  moveSpaceItem,
  purchaseForSpace,
  type ServiceConfig,
  storeSpaceItem,
} from "@xom/services";
import type { Request, Response } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ItemsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
  ) {}

  @Patch("space-items/:spaceItemId")
  async move(@AuthUserId() userId: string, @Req() req: Request) {
    const { spaceItemId } = contract("moveSpaceItem").params(req.params);
    const body = contract("moveSpaceItem").body(req.body);
    return contract("moveSpaceItem").response(
      await moveSpaceItem(this.editDeps(), userId, spaceItemId, body),
    );
  }

  @Delete("space-items/:spaceItemId")
  @HttpCode(204)
  async store(@AuthUserId() userId: string, @Req() req: Request) {
    const { spaceItemId } = contract("storeSpaceItem").params(req.params);
    await storeSpaceItem(this.editDeps(), userId, spaceItemId);
  }

  private editDeps() {
    return { db: this.db, eventBus: this.eventBus, clock: this.clock, ids: this.ids };
  }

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

  @Post("spaces/:spaceId/purchases")
  @HttpCode(201)
  async purchase(
    @AuthUserId() userId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { spaceId } = contract("createSpacePurchase").params(req.params);
    const body = contract("createSpacePurchase").body(req.body);
    const result = await purchaseForSpace(
      this.editDeps(),
      userId,
      spaceId,
      req.header(IDEMPOTENCY_HEADER) ?? "",
      body,
    );
    if (result.outcome === "vote_required") res.status(202);
    return contract("createSpacePurchase").response(result);
  }

  @Get("spaces/:spaceId/votes")
  async votes(@AuthUserId() userId: string, @Req() req: Request) {
    const { spaceId } = contract("listVotes").params(req.params);
    const query = contract("listVotes").query(req.query);
    return contract("listVotes").response(await listVotes({ db: this.db }, userId, spaceId, query));
  }

  @Get("votes/:voteId")
  async vote(@AuthUserId() userId: string, @Req() req: Request) {
    const { voteId } = contract("getVote").params(req.params);
    return contract("getVote").response(await getVote({ db: this.db }, userId, voteId));
  }

  @Put("votes/:voteId/ballot")
  async ballot(@AuthUserId() userId: string, @Req() req: Request) {
    const { voteId } = contract("castBallot").params(req.params);
    const { ballot } = contract("castBallot").body(req.body);
    return contract("castBallot").response(await castBallot(this.editDeps(), userId, voteId, ballot));
  }

  @Delete("votes/:voteId")
  @HttpCode(204)
  async cancel(@AuthUserId() userId: string, @Req() req: Request) {
    const { voteId } = contract("cancelVote").params(req.params);
    await cancelVote(this.editDeps(), userId, voteId);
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
