/** Biến môi trường dạng bản đồ tên → giá trị (thường là `process.env`). */
export type Env = Record<string, string | undefined>;
/**
 * Môi trường chạy: `dev`, `test` hoặc `production`. Chỉ `dev` và `test` được dùng đồ giả (mailer console, identity giả).
 */
export type AppEnv = "dev" | "test" | "production";

const MIN_SECRET_LENGTH = 32;

export function need(env: Env, name: string, why: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required ${why}`);
  return v;
}

/** Đọc `APP_ENV`. Fail-closed: không đặt hoặc rỗng thì coi là `production`; giá trị lạ thì ném lỗi. */
export function appEnv(env: Env): AppEnv {
  const v = env.APP_ENV;
  if (v === undefined || v === "") return "production";
  if (v === "dev" || v === "test" || v === "production") return v;
  throw new Error(`Unknown APP_ENV "${v}" (expected dev, test or production)`);
}

export const isLocal = (env: Env) => appEnv(env) !== "production";

/**
 * Đọc khoá bí mật `name` từ env: bắt buộc có.
 * Tối thiểu 16 ký tự; ở `production` phải từ 32 ký tự. Thiếu hoặc ngắn thì ném lỗi, app không khởi động.
 */
export function requireSecret(env: Env, name: string): string {
  const v = need(env, name, "to sign tokens");
  if (!isLocal(env) && v.length < MIN_SECRET_LENGTH)
    throw new Error(`${name} must be at least ${MIN_SECRET_LENGTH} characters when APP_ENV=production`);
  if (v.length < 16) throw new Error(`${name} must be at least 16 characters`);
  return v;
}
