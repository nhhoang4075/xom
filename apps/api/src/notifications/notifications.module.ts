import { Module } from "@nestjs/common";
import { NotificationsController } from "#src/notifications/notifications.controller.ts";

@Module({ controllers: [NotificationsController] })
export class NotificationsModule {}
