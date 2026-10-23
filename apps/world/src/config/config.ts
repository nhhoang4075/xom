import { type AppEnv, appEnv, type Env } from "@xom/adapters";

/** Cấu hình đã kiểm tra của app world, đọc từ biến môi trường bởi {@link loadConfig}. */
export interface WorldConfig {
  /** Môi trường chạy (`development`, `test`, `production`...), từ `APP_ENV`. */
  appEnv: AppEnv;
  /** Chuỗi kết nối PostgreSQL, từ `DATABASE_URL`. */
  databaseUrl: string;
  /** Cổng HTTP/WebSocket world lắng nghe, từ `WORLD_PORT` (mặc định 3002; 0 = hệ điều hành chọn). */
  port: number;
  /** Origin duy nhất được phép mở WebSocket (chống Cross-Site WebSocket Hijacking), từ `WEB_ORIGIN`. */
  webOrigin: string;
  /** Tên instance world, từ `WORLD_INSTANCE` (mặc định `world-1`). Mỗi bản world đang chạy phải một tên khác nhau: nó là tên consumer và hậu tố của nhóm đọc EventBus (`world:<tên>`). */
  instance: string;
}

function need(env: Env, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required`);
  return v;
}

/**
 * Đọc và kiểm tra biến môi trường thành {@link WorldConfig}; ném lỗi ngay lúc khởi động nếu thiếu hoặc không an toàn.
 * Luật `WEB_ORIGIN` giống `apps/api`: đúng một origin, không wildcard, không path, và phải là https khi production.
 */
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
    instance: env.WORLD_INSTANCE || "world-1",
  };
}
