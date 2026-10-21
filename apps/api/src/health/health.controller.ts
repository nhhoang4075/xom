import { Controller, Get, Inject } from "@nestjs/common";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";

/** Kiểm tra sống của api (spec/05 §8 nhóm ops). */
@Controller()
export class HealthController {
  constructor(@Inject(CONFIG) private config: ApiConfig) {}

  /** `GET /health` (công khai): trả `{ ok: true, version }`. */
  @Get("health")
  health() {
    return contract("health").response({ ok: true, version: this.config.version });
  }
}
