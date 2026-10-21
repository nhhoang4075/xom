import { Module } from "@nestjs/common";
import { SpacesController } from "#src/spaces/spaces.controller.ts";

/** Module tính năng `spaces`: controller (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [SpacesController] })
export class SpacesModule {}
