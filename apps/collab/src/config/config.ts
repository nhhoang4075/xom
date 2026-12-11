import { type AppEnv, appEnv, type Env } from "@xom/adapters";

export interface CollabConfig {
  appEnv: AppEnv;
  port: number;
  instance: string;
  databaseUrl: string;
  jwksUrl: URL;
  internalSecret: string | undefined;
}

const LOCAL_JWKS_URL = "http://localhost:3001/.well-known/jwks.json";

export function loadConfig(env: Env): CollabConfig {
  const port = Number(env.COLLAB_PORT ?? 3003);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("COLLAB_PORT must be a port number");
  const production = appEnv(env) === "production";
  const jwks = env.COLLAB_JWKS_URL || (production ? undefined : LOCAL_JWKS_URL);
  if (!jwks) throw new Error("COLLAB_JWKS_URL is required in production: the api's /.well-known/jwks.json");
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required to read members and boards");
  return {
    appEnv: appEnv(env),
    port,
    instance: env.COLLAB_INSTANCE || "collab-1",
    databaseUrl: env.DATABASE_URL,
    jwksUrl: new URL(jwks),
    internalSecret: env.COLLAB_INTERNAL_SECRET || undefined,
  };
}
