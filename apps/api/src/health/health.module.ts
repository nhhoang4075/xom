import { Module } from "@nestjs/common";
import { HealthController } from "#src/health/health.controller.ts";

/** Module `health`: kiểm tra sống (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [HealthController] })
export class HealthModule {}
