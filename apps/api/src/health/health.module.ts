import { Module } from "@nestjs/common";
import { HealthController } from "#src/health/health.controller.ts";

@Module({ controllers: [HealthController] })
export class HealthModule {}
