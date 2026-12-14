import { Module } from "@nestjs/common";
import { ItemsController } from "#src/items/items.controller.ts";

@Module({ controllers: [ItemsController] })
export class ItemsModule {}
