import { Controller, Delete, Get, HttpCode, Inject, Req, Version } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import type { ChatMessageDto, ChatMessageV2Dto } from "@xom/protocol";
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

function toV1ChatMessage(message: ChatMessageV2Dto): ChatMessageDto {
  const firstChatImageId = message.chatImageIds[0];
  return {
    chatMessageId: message.chatMessageId,
    channel: message.channel,
    spaceId: message.spaceId,
    zoneId: message.zoneId,
    sender: message.sender,
    toUserId: message.toUserId,
    text: message.text,
    mentions: message.mentions,
    mentionAll: message.mentionAll,
    fileId: message.fileIds[0] ?? null,
    ...(firstChatImageId ? { chatImageId: firstChatImageId } : {}),
    createdAt: message.createdAt,
  };
}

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
    const result = await listSpaceChat({ db: this.db, config: this.serviceConfig }, actor, spaceId, query);
    return contract("listSpaceChat").response({ ...result, items: result.items.map(toV1ChatMessage) });
  }

  @Version("2")
  @Get("spaces/:spaceId/chat-messages")
  async spaceChatV2(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listSpaceChatV2").params(req.params);
    const query = contract("listSpaceChatV2").query(req.query);
    return contract("listSpaceChatV2").response(
      await listSpaceChat({ db: this.db, config: this.serviceConfig }, actor, spaceId, query),
    );
  }

  @Get("me/dm-threads")
  async dmThreads(@Req() req: Request, @AuthUserId() actor: string) {
    const query = contract("listDmThreads").query(req.query);
    const result = await listDmThreads({ db: this.db, config: this.serviceConfig }, actor, query);
    return contract("listDmThreads").response({
      ...result,
      items: result.items.map((thread) => ({ ...thread, lastMessage: toV1ChatMessage(thread.lastMessage) })),
    });
  }

  @Version("2")
  @Get("me/dm-threads")
  async dmThreadsV2(@Req() req: Request, @AuthUserId() actor: string) {
    const query = contract("listDmThreadsV2").query(req.query);
    return contract("listDmThreadsV2").response(
      await listDmThreads({ db: this.db, config: this.serviceConfig }, actor, query),
    );
  }

  @Get("me/dm-threads/:userId")
  async dmMessages(@Req() req: Request, @AuthUserId() actor: string) {
    const { userId } = contract("listDmMessages").params(req.params);
    const query = contract("listDmMessages").query(req.query);
    const result = await listDmMessages({ db: this.db, config: this.serviceConfig }, actor, userId, query);
    return contract("listDmMessages").response({ ...result, items: result.items.map(toV1ChatMessage) });
  }

  @Version("2")
  @Get("me/dm-threads/:userId")
  async dmMessagesV2(@Req() req: Request, @AuthUserId() actor: string) {
    const { userId } = contract("listDmMessagesV2").params(req.params);
    const query = contract("listDmMessagesV2").query(req.query);
    return contract("listDmMessagesV2").response(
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
