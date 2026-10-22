import { type AppEnv, appEnv, type Env } from "@xom/adapters";

/** Cấu hình đã kiểm tra của app worker, đọc từ biến môi trường bởi {@link loadConfig}. */
export interface WorkerConfig {
  /** Môi trường chạy (`dev`, `test`, `production`), từ `APP_ENV`. */
  appEnv: AppEnv;
  /** Chuỗi kết nối PostgreSQL, từ `DATABASE_URL`. */
  databaseUrl: string;
  /** Tên consumer trong group `worker` (duy nhất giữa các bản worker đang chạy), từ `WORKER_CONSUMER` (mặc định `worker-1`). */
  consumerName: string;
}

/** Đọc và kiểm tra biến môi trường thành {@link WorkerConfig}; thiếu thì ném lỗi ngay lúc khởi động. */
export function loadConfig(env: Env): WorkerConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  return { appEnv: appEnv(env), databaseUrl, consumerName: env.WORKER_CONSUMER || "worker-1" };
}
