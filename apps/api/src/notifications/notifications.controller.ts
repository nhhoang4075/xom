import { Controller, Get, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { Db } from "@xom/db";
import {
  countUnreadNotifications,
  listNotifications,
  markNotificationsRead,
  type ServiceConfig,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class NotificationsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("notifications")
  async list(@Req() req: Request, @AuthUserId() userId: string) {
    const query = contract("listNotifications").query(req.query);
    return contract("listNotifications").response(
      await listNotifications({ db: this.db, config: this.serviceConfig }, userId, query),
    );
  }

  @Get("notifications/unread-count")
  async unreadCount(@AuthUserId() userId: string) {
    const unreadCount = await countUnreadNotifications({ db: this.db }, userId);
    return contract("countUnreadNotifications").response({ unreadCount });
  }

  @Post("notifications/read")
  @HttpCode(204)
  async markRead(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("markNotificationsRead").body(req.body ?? {});
    await markNotificationsRead({ db: this.db, clock: this.clock }, userId, body);
  }
}
