import { Module } from "@nestjs/common";
import { ChatImagesController } from "#src/chat-images/chat-images.controller.ts";

@Module({ controllers: [ChatImagesController] })
export class ChatImagesModule {}
