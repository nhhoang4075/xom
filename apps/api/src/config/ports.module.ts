import { Global, Module } from "@nestjs/common";
import type { Deps } from "@xom/services";
import type { ApiConfig } from "#src/config/config.ts";
import {
  CLOCK,
  CONFIG,
  DB,
  IDENTITY,
  IDS,
  MAILER,
  OBJECT_STORE,
  RATE_LIMITER,
  SERVICE_CONFIG,
  TOKEN_SIGNER,
} from "#src/config/tokens.ts";

/**
 * Dựng module toàn cục lắp mọi port và cấu hình, mỗi thứ một provider theo token riêng (spec/03 §4).
 * Nhận `Deps` làm đầu vào cho gọn (test truyền bản giả), nhưng bên trong tách từng trường ra token của nó.
 */
export function portsModule(config: ApiConfig, deps: Deps) {
  const providers = [
    { provide: CONFIG, useValue: config },
    { provide: SERVICE_CONFIG, useValue: deps.config },
    { provide: DB, useValue: deps.db },
    { provide: CLOCK, useValue: deps.clock },
    { provide: IDS, useValue: deps.ids },
    { provide: MAILER, useValue: deps.mailer },
    { provide: IDENTITY, useValue: deps.identity },
    { provide: TOKEN_SIGNER, useValue: deps.signer },
    { provide: OBJECT_STORE, useValue: deps.objectStore },
    { provide: RATE_LIMITER, useValue: deps.rateLimiter },
  ];
  @Global()
  @Module({ providers, exports: providers.map((p) => p.provide) })
  class PortsModule {}
  return PortsModule;
}
