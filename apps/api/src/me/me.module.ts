import { Module } from "@nestjs/common";
import { MeController } from "#src/me/me.controller.ts";

@Module({ controllers: [MeController] })
export class MeModule {}
