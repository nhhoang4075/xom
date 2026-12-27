import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import {
  cancelJoinRequest,
  createJoinRequest,
  getMyJoinRequest,
  listJoinRequests,
  resolveJoinRequest,
  type ServiceConfig,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class JoinRequestsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  private get writeDeps() {
    return { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus };
  }

  @Post("spaces/:spaceId/join-requests")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("createJoinRequest").params(req.params);
    return contract("createJoinRequest").response(await createJoinRequest(this.writeDeps, userId, spaceId));
  }

  @Get("spaces/:spaceId/join-requests")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listJoinRequests").params(req.params);
    const query = contract("listJoinRequests").query(req.query);
    return contract("listJoinRequests").response(
      await listJoinRequests({ db: this.db, config: this.serviceConfig }, actor, spaceId, query),
    );
  }

  @Get("spaces/:spaceId/join-requests/me")
  async mine(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("getMyJoinRequest").params(req.params);
    return contract("getMyJoinRequest").response(await getMyJoinRequest({ db: this.db }, userId, spaceId));
  }

  @Patch("join-requests/:joinRequestId")
  async resolve(@Req() req: Request, @AuthUserId() actor: string) {
    const { joinRequestId } = contract("resolveJoinRequest").params(req.params);
    const body = contract("resolveJoinRequest").body(req.body ?? {});
    return contract("resolveJoinRequest").response(
      await resolveJoinRequest(this.writeDeps, actor, joinRequestId, body),
    );
  }

  @Delete("join-requests/:joinRequestId")
  @HttpCode(204)
  async cancel(@Req() req: Request, @AuthUserId() userId: string) {
    const { joinRequestId } = contract("cancelJoinRequest").params(req.params);
    await cancelJoinRequest(this.writeDeps, userId, joinRequestId);
  }
}
