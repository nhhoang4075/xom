import { Module } from "@nestjs/common";
import { JoinRequestsController } from "#src/spaces/join-requests.controller.ts";
import { SpacesController } from "#src/spaces/spaces.controller.ts";

/** Module tính năng `spaces`: controller (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [SpacesController, JoinRequestsController] })
export class SpacesModule {}
