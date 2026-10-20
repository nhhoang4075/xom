import { Module } from "@nestjs/common";
import { MeController } from "#src/me/me.controller.ts";
import { Session } from "#src/shared/session.ts";

/** Module tính năng `me`: controller và {@link Session} (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [MeController], providers: [Session] })
export class MeModule {}
