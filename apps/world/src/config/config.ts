import { type AppEnv, appEnv, type Env } from "@xom/adapters";

export interface WorldConfig {
  appEnv: AppEnv;
  databaseUrl: string;
  port: number;
  webOrigin: string;
  instance: string;
  npcSpaces?: ReadonlySet<string>;
}

function need(env: Env, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required`);
  return v;
}

export function loadConfig(env: Env): WorldConfig {
  const kind = appEnv(env);
  const webOrigin = need(env, "WEB_ORIGIN");
  let origin: URL;
  try {
    origin = new URL(webOrigin);
  } catch {
    throw new Error("WEB_ORIGIN must be an absolute origin such as https://xom.app");
  }
  if (webOrigin.includes("*") || origin.pathname !== "/" || webOrigin.endsWith("/"))
    throw new Error("WEB_ORIGIN must be one exact origin without wildcard, path or trailing slash");
  if (kind === "production" && origin.protocol !== "https:")
    throw new Error("WEB_ORIGIN must be https when APP_ENV=production");

  const port = Number(env.WORLD_PORT ?? 3002);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("WORLD_PORT must be a port number");
  return {
    appEnv: kind,
    databaseUrl: need(env, "DATABASE_URL"),
    port,
    webOrigin,
    ...(env.NPC_SPACE_IDS && {
      npcSpaces: new Set(
        env.NPC_SPACE_IDS.split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    }),
    instance: env.WORLD_INSTANCE || "world-1",
  };
}
