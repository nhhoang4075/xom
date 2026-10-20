import { Module } from "@nestjs/common";
import { Session } from "#src/shared/session.ts";
import { SpacesController } from "#src/spaces/spaces.controller.ts";

/** Module tính năng `spaces`: controller và {@link Session} (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [SpacesController], providers: [Session] })
export class SpacesModule {}
