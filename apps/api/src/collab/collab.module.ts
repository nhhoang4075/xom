import { Module } from "@nestjs/common";
import { BoardPagesController } from "#src/collab/board-pages.controller.ts";
import { CollabController } from "#src/collab/collab.controller.ts";

@Module({ controllers: [CollabController, BoardPagesController] })
export class CollabModule {}
