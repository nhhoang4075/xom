import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { HmacTokenSigner } from "./hmac-token-signer.ts";
import { FakeIdentityProvider, GoogleIdentityProvider } from "./identity.ts";
import { ConsoleMailer, ResendMailer } from "./mailer.ts";
import { systemClock, systemIds } from "./system.ts";

export type Env = Record<string, string | undefined>;
export type AppEnv = "dev" | "test" | "production";

const MIN_SECRET_LENGTH = 32;

function need(env: Env, name: string, why: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required ${why}`);
  return v;
}

/** Fail closed: anything unset is production. */
export function appEnv(env: Env): AppEnv {
  const v = env.APP_ENV;
  if (v === undefined || v === "") return "production";
  if (v === "dev" || v === "test" || v === "production") return v;
  throw new Error(`Unknown APP_ENV "${v}" (expected dev, test or production)`);
}

const isLocal = (env: Env) => appEnv(env) !== "production";

/** A secret must exist; in production it must also be long enough. */
export function requireSecret(env: Env, name: string): string {
  const v = need(env, name, "to sign tokens");
  if (!isLocal(env) && v.length < MIN_SECRET_LENGTH)
    throw new Error(`${name} must be at least ${MIN_SECRET_LENGTH} characters when APP_ENV=production`);
  if (v.length < 16) throw new Error(`${name} must be at least 16 characters`);
  return v;
}

/** MAILER must be set: `resend`, or `console` (only when APP_ENV is dev or test). */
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

/** IDENTITY must be set: `google`, or `fake` (only when APP_ENV is dev or test: it lets anyone log in as anyone). */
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

export interface Adapters {
  appEnv: AppEnv;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  identity: IdentityProvider;
  signer: TokenSigner;
}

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
