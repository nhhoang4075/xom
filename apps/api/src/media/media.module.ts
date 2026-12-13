import { Module } from "@nestjs/common";
import { MediaController } from "#src/media/media.controller.ts";
import { RecordingsController } from "#src/media/recordings.controller.ts";

@Module({ controllers: [MediaController, RecordingsController] })
export class MediaModule {}
