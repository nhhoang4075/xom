import { Controller, Get, Inject, Put, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { Db } from "@xom/db";
import {
  getWhiteboardLibrary,
  listCollabDocs,
  type ServiceConfig,
  updateWhiteboardLibrary,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class CollabController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/collab-docs")
  async docs(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("listCollabDocs").params(req.params);
    const query = contract("listCollabDocs").query(req.query);
    const out = await listCollabDocs({ db: this.db, config: this.serviceConfig }, userId, spaceId, query);
    return contract("listCollabDocs").response(out);
  }

  @Get("spaces/:spaceId/whiteboard-library")
  async library(@AuthUserId() userId: string, @Req() req: Request) {
    const { spaceId } = contract("getWhiteboardLibrary").params(req.params);
    const out = await getWhiteboardLibrary({ db: this.db }, userId, spaceId);
    return contract("getWhiteboardLibrary").response(out);
  }

  @Put("spaces/:spaceId/whiteboard-library")
  async updateLibrary(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("updateWhiteboardLibrary").params(req.params);
    const body = contract("updateWhiteboardLibrary").body(req.body);
    const out = await updateWhiteboardLibrary({ db: this.db, clock: this.clock }, userId, spaceId, body);
    return contract("updateWhiteboardLibrary").response(out);
  }
}
