import { Module } from "@nestjs/common";
import { MediaController } from "#src/media/media.controller.ts";

@Module({ controllers: [MediaController] })
export class MediaModule {}
