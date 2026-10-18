import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createAdapters, type Env } from "@xom/adapters";
import { createDb } from "@xom/db";
import { API_BASE } from "@xom/protocol";
import { DEFAULT_CONFIG, type Deps } from "@xom/services";
import { AuthController } from "./auth.controller.ts";
import { type ApiConfig, loadConfig } from "./config.ts";
import { ErrorFilter, Session, writeGuard } from "./http.ts";
import { MeController } from "./me.controller.ts";
import { SpacesController } from "./spaces.controller.ts";
import { CONFIG, DEPS } from "./tokens.ts";

/** `AppModule` wires ports by DI token (spec/03 §4); controllers only call use cases in @xom/services. */
export function appModule(config: ApiConfig, deps: Deps) {
  @Module({
    controllers: [AuthController, MeController, SpacesController],
    providers: [{ provide: CONFIG, useValue: config }, { provide: DEPS, useValue: deps }, Session],
  })
  class AppModule {}
  return AppModule;
}

/** Build the Nest app from explicit config and deps (tests pass fakes). Not listening yet. */
export async function createApp(config: ApiConfig, deps: Deps): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(appModule(config, deps), {
    logger: config.appEnv === "test" ? false : ["error", "warn", "log"],
  });
  app.setGlobalPrefix(API_BASE.replace(/^\//, ""));
  app.enableCors({ origin: config.webOrigin, credentials: true });
  app.use(writeGuard(config.webOrigin));
  app.useGlobalFilters(new ErrorFilter());
  app.set("trust proxy", 1); // Railway terminates TLS in front of us
  app.disable("x-powered-by");
  return app;
}

/** Real runtime: env → config, db, adapters. Throws at boot on anything missing or unsafe. */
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
