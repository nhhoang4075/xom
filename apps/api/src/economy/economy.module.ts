import { Module } from "@nestjs/common";
import { EconomyController } from "#src/economy/economy.controller.ts";

@Module({ controllers: [EconomyController] })
export class EconomyModule {}
