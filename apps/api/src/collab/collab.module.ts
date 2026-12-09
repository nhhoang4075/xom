import { Module } from "@nestjs/common";
import { CollabController } from "#src/collab/collab.controller.ts";

@Module({ controllers: [CollabController] })
export class CollabModule {}
