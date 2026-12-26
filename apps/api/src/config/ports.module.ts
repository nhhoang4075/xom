import { Global, Module } from "@nestjs/common";
import type { LiveKitWebhook } from "@xom/adapters";
import type { Db } from "@xom/db";
import type { Deps } from "@xom/services";
import type { ApiConfig } from "#src/config/config.ts";
import {
  CLOCK,
  COLLAB,
  CONFIG,
  DB,
  EVENT_BUS,
  HUMAN_CHECK,
  IDENTITY,
  IDS,
  LIVEKIT_WEBHOOK,
  MAILER,
  MEDIA,
  OBJECT_STORE,
  PRESENCE_STORE,
  RATE_LIMITER,
  SERVICE_CONFIG,
  TOKEN_SIGNER,
} from "#src/config/tokens.ts";
import { transactionAwareDb } from "#src/shared/transaction-aware-db.ts";

export type ApiDeps = Deps & { livekitWebhook?: LiveKitWebhook | undefined };

/**
 * Dựng module toàn cục lắp mọi port và cấu hình, mỗi thứ một provider theo token riêng (spec/03 §4).
 * Nhận `Deps` làm đầu vào cho gọn (test truyền bản giả), nhưng bên trong tách từng trường ra token của nó.
 */
export function portsModule(config: ApiConfig, deps: ApiDeps) {
  const db = transactionAwareDb(deps.db);
  const providers = [
    { provide: CONFIG, useValue: config },
    { provide: SERVICE_CONFIG, useValue: deps.config },
    { provide: DB, useValue: db as Db },
    { provide: CLOCK, useValue: deps.clock },
    { provide: COLLAB, useValue: deps.collab },
    { provide: IDS, useValue: deps.ids },
    { provide: MAILER, useValue: deps.mailer },
    { provide: HUMAN_CHECK, useValue: deps.humanCheck },
    { provide: LIVEKIT_WEBHOOK, useValue: deps.livekitWebhook ?? null },
    { provide: MEDIA, useValue: deps.media },
    { provide: IDENTITY, useValue: deps.identity },
    { provide: TOKEN_SIGNER, useValue: deps.signer },
    { provide: OBJECT_STORE, useValue: deps.objectStore },
    { provide: RATE_LIMITER, useValue: deps.rateLimiter },
    { provide: PRESENCE_STORE, useValue: deps.presenceStore },
    { provide: EVENT_BUS, useValue: deps.eventBus },
  ];
  @Global()
  @Module({ providers, exports: providers.map((p) => p.provide) })
  class PortsModule {}
  return PortsModule;
}
