import { Controller, Get, Inject } from "@nestjs/common";
import type { ApiConfig } from "#src/config/config.ts";
import { CONFIG } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class HealthController {
  constructor(@Inject(CONFIG) private config: ApiConfig) {}

  @Get("health")
  health() {
    return contract("health").response({ ok: true, version: this.config.version });
  }
}
