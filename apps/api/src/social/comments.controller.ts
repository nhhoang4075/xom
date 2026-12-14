import { Controller, Delete, Get, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import { createComment, deleteComment, listComments, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class CommentsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("comments")
  async list(@Req() req: Request, @AuthUserId() viewerId: string | null) {
    const query = contract("listComments").query(req.query);
    return contract("listComments").response(
      await listComments({ db: this.db, config: this.serviceConfig }, viewerId, query),
    );
  }

  @Post("comments")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() authorId: string) {
    const body = contract("createComment").body(req.body ?? {});
    return contract("createComment").response(
      await createComment(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        authorId,
        body,
      ),
    );
  }

  @Delete("comments/:commentId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actorId: string) {
    const { commentId } = contract("deleteComment").params(req.params);
    await deleteComment({ db: this.db, clock: this.clock }, actorId, commentId);
  }
}
