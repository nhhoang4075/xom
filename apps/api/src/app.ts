import "reflect-metadata";
import { Module, VersioningType } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR, NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createAdapters, type Env, liveKitWebhook, requireSecret } from "@xom/adapters";
import { createDb } from "@xom/db";
import { DEFAULT_API_VERSION, WHITEBOARD_LIBRARY_MAX_BODY_BYTES } from "@xom/protocol";
import { DEFAULT_CONFIG } from "@xom/services";
import { AuthController } from "#src/auth/auth.controller.ts";
import { AuthModule } from "#src/auth/auth.module.ts";
import { JwksController } from "#src/auth/jwks.controller.ts";
import { CalendarController } from "#src/calendar/calendar.controller.ts";
import { CalendarModule } from "#src/calendar/calendar.module.ts";
import { ChatController } from "#src/chat/chat.controller.ts";
import { ChatModule } from "#src/chat/chat.module.ts";
import { ChatImagesController } from "#src/chat-images/chat-images.controller.ts";
import { ChatImagesModule } from "#src/chat-images/chat-images.module.ts";
import { BoardPagesController } from "#src/collab/board-pages.controller.ts";
import { CollabController } from "#src/collab/collab.controller.ts";
import { CollabModule } from "#src/collab/collab.module.ts";
import { type ApiConfig, loadConfig } from "#src/config/config.ts";
import { type ApiDeps, portsModule } from "#src/config/ports.module.ts";
import { EconomyController } from "#src/economy/economy.controller.ts";
import { EconomyModule } from "#src/economy/economy.module.ts";
import { FilesController } from "#src/files/files.controller.ts";
import { FilesModule } from "#src/files/files.module.ts";
import { HealthController } from "#src/health/health.controller.ts";
import { HealthModule } from "#src/health/health.module.ts";
import { ItemsController } from "#src/items/items.controller.ts";
import { ItemsModule } from "#src/items/items.module.ts";
import { MeController } from "#src/me/me.controller.ts";
import { MeModule } from "#src/me/me.module.ts";
import { MediaController } from "#src/media/media.controller.ts";
import { MediaModule } from "#src/media/media.module.ts";
import { RecordingsController } from "#src/media/recordings.controller.ts";
import { NotificationsController } from "#src/notifications/notifications.controller.ts";
import { NotificationsModule } from "#src/notifications/notifications.module.ts";
import { PhotosController } from "#src/photos/photos.controller.ts";
import { PhotosModule } from "#src/photos/photos.module.ts";
import { RadioDiscsController } from "#src/radio-discs/radio-discs.controller.ts";
import { RadioDiscsModule } from "#src/radio-discs/radio-discs.module.ts";
import { RadioTracksController } from "#src/radio-tracks/radio-tracks.controller.ts";
import { RadioTracksModule } from "#src/radio-tracks/radio-tracks.module.ts";
import { AuthGuard } from "#src/shared/auth.guard.ts";
import { ErrorFilter } from "#src/shared/errors.ts";
import { IdempotencyInterceptor } from "#src/shared/idempotency.interceptor.ts";
import {
  deferCreateSpaceBodyError,
  isLiveKitWebhook,
  isWhiteboardLibraryUpload,
  requireJsonBody,
} from "#src/shared/json-body.ts";
import { RateLimitGuard } from "#src/shared/rate-limit.guard.ts";
import { requestIdMiddleware } from "#src/shared/request-id.middleware.ts";
import { ResponseContractInterceptor } from "#src/shared/response-contract.interceptor.ts";
import { CommentsController } from "#src/social/comments.controller.ts";
import { SocialModule } from "#src/social/social.module.ts";
import { BansController } from "#src/spaces/bans.controller.ts";
import { ReportsController } from "#src/spaces/reports.controller.ts";
import { SpacesController } from "#src/spaces/spaces.controller.ts";
import { SpacesModule } from "#src/spaces/spaces.module.ts";
import { DevObjectsController } from "#src/users/dev-objects.controller.ts";
import { UsersController } from "#src/users/users.controller.ts";
import { UsersModule } from "#src/users/users.module.ts";

/** Mọi controller của api. Test `routes.test.ts` và `contract-guard.test.ts` đọc danh sách này để đối chiếu route với contract. */
export const API_CONTROLLERS = [
  AuthController,
  BoardPagesController,
  CalendarController,
  ChatController,
  ChatImagesController,
  CollabController,
  CommentsController,
  EconomyController,
  FilesController,
  JwksController,
  HealthController,
  ItemsController,
  MeController,
  MediaController,
  RecordingsController,
  NotificationsController,
  PhotosController,
  RadioDiscsController,
  RadioTracksController,
  SpacesController,
  BansController,
  ReportsController,
  UsersController,
  DevObjectsController,
];

/**
 * Dựng `AppModule` của NestJS: module toàn cục lắp từng port và cấu hình bằng token DI riêng ({@link portsModule}), các module tính năng, và {@link AuthGuard} toàn cục (mức xác thực lấy từ contract).
 * Controller chỉ gọi use case trong `@xom/services` (spec/03 §4).
 * `DevObjectsController` chỉ đăng ký khi `APP_ENV !== "production"` (spec/06 §6).
 */
export function appModule(config: ApiConfig, deps: ApiDeps) {
  const isDevOrTest = config.appEnv !== "production";
  const controllers = isDevOrTest ? [DevObjectsController] : [];
  @Module({
    imports: [
      portsModule(config, deps),
      AuthModule,
      CalendarModule,
      ChatModule,
      ChatImagesModule,
      CollabModule,
      EconomyModule,
      FilesModule,
      HealthModule,
      ItemsModule,
      MeModule,
      MediaModule,
      NotificationsModule,
      PhotosModule,
      RadioDiscsModule,
      RadioTracksModule,
      SpacesModule,
      SocialModule,
      UsersModule,
    ],
    controllers,
    providers: [
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_GUARD, useClass: RateLimitGuard },
      { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      { provide: APP_INTERCEPTOR, useClass: ResponseContractInterceptor },
    ],
  })
  class AppModule {}
  return AppModule;
}

/**
 * Dựng ứng dụng Nest từ cấu hình và `Deps` truyền vào (test truyền bản giả), chưa lắng nghe.
 * Bật phiên bản theo URL (`/v1/...` mặc định, handler có `@Version("2")` ở `/v2/...`, `@Version(VERSION_NEUTRAL)` không tiền tố), CORS đúng một origin có cookie, body chỉ nhận JSON (khác thì 400), `ErrorFilter` đổi lỗi sang dạng `{ error }` (spec/05 §1, §3), và `ResponseContractInterceptor` kiểm tra mọi response JSON theo contract.
 * Xác thực và chống CSRF (kiểm `Origin` ở endpoint cookie) do {@link AuthGuard} làm theo mức `auth` của từng endpoint (spec/05 §2).
 */
export async function createApp(config: ApiConfig, deps: ApiDeps): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(appModule(config, deps), {
    bodyParser: false,
    logger: config.appEnv === "test" ? false : ["error", "warn", "log"],
  });
  // URI versioning instead of a global /v1 prefix: v2 handlers and absolute paths (VERSION_NEUTRAL) fit in (spec/05 §10)
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: String(DEFAULT_API_VERSION) });
  app.enableCors({
    origin: config.webOrigin,
    credentials: true,
    exposedHeaders: ["RateLimit", "RateLimit-Policy", "Retry-After", "x-request-id"],
  });
  app.use(requestIdMiddleware(deps.ids));
  app.use(requireJsonBody());
  app.useBodyParser("json", { limit: WHITEBOARD_LIBRARY_MAX_BODY_BYTES, type: isWhiteboardLibraryUpload });
  app.useBodyParser("raw", { type: isLiveKitWebhook });
  app.useBodyParser("json");
  app.use(deferCreateSpaceBodyError());
  app.useGlobalFilters(new ErrorFilter());
  app.set("trust proxy", 1); // Railway terminates TLS in front of us
  app.disable("x-powered-by");
  return app;
}

/** Dựng runtime thật từ biến môi trường: cấu hình, kết nối DB và adapter; trả `config`, `deps` và hàm `close` để đóng adapter và DB. Ném lỗi khi khởi động nếu thiếu hoặc không an toàn. */
export function buildFromEnv(env: Env = process.env) {
  const config = loadConfig(env);
  const adapters = createAdapters(env);
  const { db, close: closeDb } = createDb(config.databaseUrl);
  const deps: ApiDeps = {
    db,
    clock: adapters.clock,
    ids: adapters.ids,
    mailer: adapters.mailer,
    humanCheck: adapters.humanCheck,
    media: adapters.media,
    livekitWebhook:
      env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET
        ? liveKitWebhook(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET)
        : undefined,
    identity: adapters.identity,
    signer: adapters.signer,
    objectStore: adapters.objectStore,
    rateLimiter: adapters.rateLimiter,
    collab: adapters.collab,
    eventBus: adapters.eventBus,
    config: {
      ...DEFAULT_CONFIG,
      webOrigin: config.webOrigin,
      worldUrl: config.worldUrl,
      refreshTokenSecret: requireSecret(env, "REFRESH_TOKEN_SECRET"),
      cursorSecret: requireSecret(env, "CURSOR_SECRET"),
    },
  };
  /** Đóng adapter (client Redis dùng chung, nếu có) rồi DB. */
  const close = async () => {
    await adapters.close();
    await closeDb();
  };
  return { config, deps, close };
}
