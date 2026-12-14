import { Controller, Delete, Get, HttpCode, Inject, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import {
  deleteChatMessage,
  listDmMessages,
  listDmThreads,
  listSpaceChat,
  type ServiceConfig,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ChatController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/chat-messages")
  async spaceChat(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listSpaceChat").params(req.params);
    const query = contract("listSpaceChat").query(req.query);
    return contract("listSpaceChat").response(
      await listSpaceChat({ db: this.db, config: this.serviceConfig }, actor, spaceId, query),
    );
  }

  @Get("me/dm-threads")
  async dmThreads(@Req() req: Request, @AuthUserId() actor: string) {
    const query = contract("listDmThreads").query(req.query);
    return contract("listDmThreads").response(
      await listDmThreads({ db: this.db, config: this.serviceConfig }, actor, query),
    );
  }

  @Get("me/dm-threads/:userId")
  async dmMessages(@Req() req: Request, @AuthUserId() actor: string) {
    const { userId } = contract("listDmMessages").params(req.params);
    const query = contract("listDmMessages").query(req.query);
    return contract("listDmMessages").response(
      await listDmMessages({ db: this.db, config: this.serviceConfig }, actor, userId, query),
    );
  }

  @Delete("chat-messages/:chatMessageId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actor: string) {
    const { chatMessageId } = contract("deleteChatMessage").params(req.params);
    await deleteChatMessage(
      { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
      actor,
      chatMessageId,
    );
  }
}
