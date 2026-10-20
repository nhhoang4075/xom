import { type AppEnv, appEnv, type Env } from "@xom/adapters";

/** Cấu hình đã kiểm tra của app api, do {@link loadConfig} đọc từ biến môi trường. */
export interface ApiConfig {
  /** Môi trường chạy (`development`, `test`, `production`...), từ `APP_ENV`. */
  appEnv: AppEnv;
  /** Chuỗi kết nối PostgreSQL, từ `DATABASE_URL`. */
  databaseUrl: string;
  /** Cổng REST API lắng nghe, từ `API_PORT` (mặc định 3001). */
  port: number;
  /** Origin duy nhất được CORS cho phép (kèm cookie). Không bao giờ là `*`. Từ `WEB_ORIGIN`. */
  webOrigin: string;
  /** Địa chỉ WebSocket của app world (`ws://` hoặc `wss://`) để trả cho client khi cấp connection token. Từ `WORLD_URL`. */
  worldUrl: string;
  /** Cookie có cờ `Secure` ở mọi nơi trừ `APP_ENV=dev|test` (tức chỉ khi production). */
  cookieSecure: boolean;
}

function need(env: Env, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required`);
  return v;
}

/**
 * Đọc và kiểm tra biến môi trường thành {@link ApiConfig}; ném lỗi ngay lúc khởi động nếu thiếu hoặc không an toàn.
 * Production bắt buộc `WEB_ORIGIN` là https và `WORLD_URL` là wss.
 */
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
