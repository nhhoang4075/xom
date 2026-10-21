import { Module } from "@nestjs/common";
import { MeController } from "#src/me/me.controller.ts";

/** Module tính năng `me`: controller (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [MeController] })
export class MeModule {}
