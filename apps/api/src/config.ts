import { type AppEnv, appEnv, type Env } from "@xom/adapters";

export interface ApiConfig {
  appEnv: AppEnv;
  databaseUrl: string;
  port: number;
  /** The one origin allowed by CORS (with credentials). Never `*`. */
  webOrigin: string;
  worldUrl: string;
  /** Cookies get the `Secure` flag everywhere except APP_ENV=dev|test. */
  cookieSecure: boolean;
}

function need(env: Env, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required`);
  return v;
}

/** Throws at boot on anything missing or unsafe. */
export function loadConfig(env: Env): ApiConfig {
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

  const worldUrl = need(env, "WORLD_URL");
  const world = new URL(worldUrl);
  if (world.protocol !== "ws:" && world.protocol !== "wss:")
    throw new Error("WORLD_URL must be ws:// or wss://");
  if (kind === "production" && world.protocol !== "wss:")
    throw new Error("WORLD_URL must be wss:// when APP_ENV=production");

  const port = Number(env.API_PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("API_PORT must be a port number");
  return {
    appEnv: kind,
    databaseUrl: need(env, "DATABASE_URL"),
    port,
    webOrigin,
    worldUrl,
    cookieSecure: kind === "production",
  };
}
