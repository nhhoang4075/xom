import { type AppEnv, appEnv, type Env } from "@xom/adapters";

export interface WorkerConfig {
  appEnv: AppEnv;
  databaseUrl: string;
  consumerName: string;
}

export function loadConfig(env: Env): WorkerConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  return { appEnv: appEnv(env), databaseUrl, consumerName: env.WORKER_CONSUMER || "worker-1" };
}
