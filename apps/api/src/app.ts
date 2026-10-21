import "reflect-metadata";
import { Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createAdapters, type Env } from "@xom/adapters";
import { createDb } from "@xom/db";
import { DEFAULT_API_VERSION } from "@xom/protocol";
import { DEFAULT_CONFIG, type Deps } from "@xom/services";
import { AuthController } from "#src/auth/auth.controller.ts";
import { AuthModule } from "#src/auth/auth.module.ts";
import { type ApiConfig, loadConfig } from "#src/config/config.ts";
import { portsModule } from "#src/config/ports.module.ts";
import { MeController } from "#src/me/me.controller.ts";
import { MeModule } from "#src/me/me.module.ts";
import { ErrorFilter } from "#src/shared/errors.ts";
import { ResponseContractInterceptor } from "#src/shared/response-contract.interceptor.ts";
import { writeGuard } from "#src/shared/write-guard.ts";
import { SpacesController } from "#src/spaces/spaces.controller.ts";
import { SpacesModule } from "#src/spaces/spaces.module.ts";
import { UsersController } from "#src/users/users.controller.ts";
import { UsersModule } from "#src/users/users.module.ts";

/** Mọi controller của api. Test `routes.test.ts` và `contract-guard.test.ts` đọc danh sách này để đối chiếu route với contract. */
export const API_CONTROLLERS = [AuthController, MeController, SpacesController, UsersController];

/** Dựng `AppModule` của NestJS: module toàn cục lắp từng port và cấu hình bằng token DI riêng ({@link portsModule}), cộng bốn module tính năng; controller chỉ gọi use case trong `@xom/services` (spec/03 §4). */
export function appModule(config: ApiConfig, deps: Deps) {
  @Module({ imports: [portsModule(config, deps), AuthModule, MeModule, SpacesModule, UsersModule] })
  class AppModule {}
  return AppModule;
}

/**
 * Dựng ứng dụng Nest từ cấu hình và `Deps` truyền vào (test truyền bản giả), chưa lắng nghe.
 * Bật phiên bản theo URL (`/v1/...` mặc định, handler có `@Version("2")` ở `/v2/...`, `@Version(VERSION_NEUTRAL)` không tiền tố), CORS đúng một origin có cookie, `writeGuard` chống CSRF, `ErrorFilter` đổi lỗi sang dạng `{ error }` (spec/05 §1, §3), và `ResponseContractInterceptor` kiểm tra mọi response JSON theo contract.
 */
export async function createApp(config: ApiConfig, deps: Deps): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(appModule(config, deps), {
    logger: config.appEnv === "test" ? false : ["error", "warn", "log"],
  });
  // URI versioning instead of a global /v1 prefix: v2 handlers and absolute paths (VERSION_NEUTRAL) fit in (spec/05 §10)
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: String(DEFAULT_API_VERSION) });
  app.enableCors({ origin: config.webOrigin, credentials: true });
  app.use(writeGuard(config.webOrigin));
  app.useGlobalFilters(new ErrorFilter());
  app.useGlobalInterceptors(new ResponseContractInterceptor());
  app.set("trust proxy", 1); // Railway terminates TLS in front of us
  app.disable("x-powered-by");
  return app;
}

/** Dựng runtime thật từ biến môi trường: cấu hình, kết nối DB và adapter; trả `config`, `deps` và hàm `close` để đóng DB. Ném lỗi khi khởi động nếu thiếu hoặc không an toàn. */
export function buildFromEnv(env: Env = process.env) {
  const config = loadConfig(env);
  const adapters = createAdapters(env);
  const { db, close } = createDb(config.databaseUrl);
  const deps: Deps = {
    db,
    clock: adapters.clock,
    ids: adapters.ids,
    mailer: adapters.mailer,
    identity: adapters.identity,
    signer: adapters.signer,
    config: { ...DEFAULT_CONFIG, webOrigin: config.webOrigin, worldUrl: config.worldUrl },
  };
  return { config, deps, close };
}
