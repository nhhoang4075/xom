import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { HmacTokenSigner } from "./hmac-token-signer.ts";
import { FakeIdentityProvider, GoogleIdentityProvider } from "./identity.ts";
import { ConsoleMailer, ResendMailer } from "./mailer.ts";
import { systemClock, systemIds } from "./system.ts";

/** Biến môi trường dạng bản đồ tên → giá trị (thường là `process.env`). */
export type Env = Record<string, string | undefined>;
/**
 * Môi trường chạy: `dev`, `test` hoặc `production`. Chỉ `dev` và `test` được dùng đồ giả (mailer console, identity giả).
 */
export type AppEnv = "dev" | "test" | "production";

const MIN_SECRET_LENGTH = 32;

function need(env: Env, name: string, why: string): string {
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

const isLocal = (env: Env) => appEnv(env) !== "production";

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

/**
 * Chọn mailer theo `MAILER` (bắt buộc, không có mặc định): `resend` (cần `RESEND_API_KEY`, `MAIL_FROM`) hoặc `console`.
 * `console` chỉ cho phép khi `APP_ENV` là dev/test vì nó in link đăng nhập; trái lại ném lỗi.
 */
export function createMailer(env: Env): Mailer {
  const kind = need(env, "MAILER", "(console | resend); there is no default");
  if (kind === "console") {
    if (!isLocal(env))
      throw new Error("MAILER=console is only allowed when APP_ENV is dev or test (it prints login links)");
    return new ConsoleMailer();
  }
  if (kind === "resend") {
    return new ResendMailer({
      apiKey: need(env, "RESEND_API_KEY", "when MAILER=resend"),
      from: need(env, "MAIL_FROM", "when MAILER=resend"),
    });
  }
  throw new Error(`Unknown MAILER "${kind}" (expected console or resend)`);
}

/**
 * Chọn nhà cung cấp danh tính theo `IDENTITY` (bắt buộc, không có mặc định): `google` (cần `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) hoặc `fake`.
 * `fake` chỉ cho phép khi `APP_ENV` là dev/test vì nó cho đăng nhập bằng email bất kỳ; trái lại ném lỗi.
 */
export function createIdentityProvider(env: Env): IdentityProvider {
  const kind = need(env, "IDENTITY", "(google | fake); there is no default");
  if (kind === "fake") {
    if (!isLocal(env))
      throw new Error("IDENTITY=fake is only allowed when APP_ENV is dev or test (it accepts any email)");
    return new FakeIdentityProvider(env.GOOGLE_REDIRECT_URI);
  }
  if (kind === "google") {
    return new GoogleIdentityProvider({
      clientId: need(env, "GOOGLE_CLIENT_ID", "when IDENTITY=google"),
      clientSecret: need(env, "GOOGLE_CLIENT_SECRET", "when IDENTITY=google"),
      redirectUri: need(env, "GOOGLE_REDIRECT_URI", "when IDENTITY=google"),
    });
  }
  throw new Error(`Unknown IDENTITY "${kind}" (expected google or fake)`);
}

/**
 * Bộ adapter đã dựng từ env, truyền cho `Deps` của services: đồng hồ, sinh ID, mailer, identity, ký token.
 */
export interface Adapters {
  appEnv: AppEnv;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  identity: IdentityProvider;
  signer: TokenSigner;
}

/**
 * Dựng toàn bộ adapter từ env; cấu hình thiếu hoặc không an toàn thì ném lỗi ngay lúc khởi động.
 * Kiểm `SESSION_SECRET` (dùng ký token) và `CONNECTION_TOKEN_SECRET`.
 */
export function createAdapters(env: Env): Adapters {
  const clock = systemClock;
  const env_ = appEnv(env);
  const sessionSecret = requireSecret(env, "SESSION_SECRET");
  requireSecret(env, "CONNECTION_TOKEN_SECRET");
  return {
    appEnv: env_,
    clock,
    ids: systemIds,
    mailer: createMailer(env),
    identity: createIdentityProvider(env),
    signer: new HmacTokenSigner(sessionSecret, clock),
  };
}
