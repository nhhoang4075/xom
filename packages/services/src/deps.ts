import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";

export interface ServiceConfig {
  /** Origin of apps/web, used to build links (magic link, invite). No trailing slash. */
  webOrigin: string;
  /** WebSocket base URL of apps/world, returned with a connection token. */
  worldUrl: string;
  sessionTtlSeconds: number;
  accessTokenTtlSeconds: number;
  magicLinkTtlSeconds: number;
  /** Magic links one address can request per hour; past that the request still looks fine but no mail goes out. */
  magicLinksPerHour: number;
  connectionTokenTtlSeconds: number;
  maxOwnedSpaces: number;
}

export const DEFAULT_CONFIG: Omit<ServiceConfig, "webOrigin" | "worldUrl"> = {
  sessionTtlSeconds: 30 * 24 * 3600,
  accessTokenTtlSeconds: 15 * 60,
  magicLinkTtlSeconds: 15 * 60,
  magicLinksPerHour: 5,
  connectionTokenTtlSeconds: 30,
  maxOwnedSpaces: 5,
};

/** Everything a use case may touch. Passed as the first parameter; never imported globally. */
export interface Deps {
  db: Db;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  identity: IdentityProvider;
  signer: TokenSigner;
  config: ServiceConfig;
}

/** The subset world needs to consume connection tokens. */
export type WorldDeps = Pick<Deps, "db" | "clock">;

export const addSeconds = (d: Date, s: number) => new Date(d.getTime() + s * 1000);
