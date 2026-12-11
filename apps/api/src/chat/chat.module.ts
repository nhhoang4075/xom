import { Module } from "@nestjs/common";
import { ChatController } from "#src/chat/chat.controller.ts";

@Module({ controllers: [ChatController] })
export class ChatModule {}
