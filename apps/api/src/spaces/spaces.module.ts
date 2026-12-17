import { Module } from "@nestjs/common";
import { BansController } from "#src/spaces/bans.controller.ts";
import { ReportsController } from "#src/spaces/reports.controller.ts";
import { SpacesController } from "#src/spaces/spaces.controller.ts";

/** Module tính năng `spaces`: controller (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [SpacesController, BansController, ReportsController] })
export class SpacesModule {}
