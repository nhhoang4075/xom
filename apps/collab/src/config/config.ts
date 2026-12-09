import { type AppEnv, appEnv, type Env } from "@xom/adapters";

export interface CollabConfig {
  appEnv: AppEnv;
  port: number;
}

export function loadConfig(env: Env): CollabConfig {
  const port = Number(env.COLLAB_PORT ?? 3003);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("COLLAB_PORT must be a port number");
  return { appEnv: appEnv(env), port };
}
