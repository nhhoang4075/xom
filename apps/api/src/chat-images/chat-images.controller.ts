import { Controller, Get, Header, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { Db } from "@xom/db";
import { completeChatImage, createChatImage, getPrivateChatImage } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, IDS, OBJECT_STORE, RATE_LIMITER } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ChatImagesController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(RATE_LIMITER) private rateLimiter: RateLimiter,
  ) {}

  private get deps() {
    return {
      db: this.db,
      clock: this.clock,
      ids: this.ids,
      objectStore: this.objectStore,
      rateLimiter: this.rateLimiter,
    };
  }

  @Post("chat-images")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() actor: string) {
    const body = contract("createChatImage").body(req.body);
    return contract("createChatImage").response(await createChatImage(this.deps, actor, body));
  }

  @Post("chat-images/:chatImageId/complete")
  @HttpCode(200)
  async complete(@Req() req: Request, @AuthUserId() actor: string) {
    const { chatImageId } = contract("completeChatImage").params(req.params);
    return contract("completeChatImage").response(await completeChatImage(this.deps, actor, chatImageId));
  }

  @Get("chat-messages/:chatMessageId/image")
  @Header("Cache-Control", "private, no-store")
  async read(@Req() req: Request, @AuthUserId() actor: string) {
    const { chatMessageId } = contract("getPrivateChatImage").params(req.params);
    const { chatImageId } = contract("getPrivateChatImage").query(req.query);
    return contract("getPrivateChatImage").response(
      await getPrivateChatImage(this.deps, actor, chatMessageId, chatImageId),
    );
  }
}
