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

function need(env: Env, name: string, why: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required ${why}`);
  return v;
}

/** MAILER=console (default) | resend. A real adapter with missing variables stops the app at boot. */
export function createMailer(env: Env): Mailer {
  const kind = env.MAILER ?? "console";
  if (kind === "console") return new ConsoleMailer();
  if (kind === "resend") {
    return new ResendMailer({
      apiKey: need(env, "RESEND_API_KEY", "when MAILER=resend"),
      from: need(env, "MAIL_FROM", "when MAILER=resend"),
    });
  }
  throw new Error(`Unknown MAILER "${kind}" (expected console or resend)`);
}

/** IDENTITY=google | fake. Defaults to google when GOOGLE_CLIENT_ID is set, otherwise fake. */
export function createIdentityProvider(env: Env): IdentityProvider {
  const kind = env.IDENTITY ?? (env.GOOGLE_CLIENT_ID ? "google" : "fake");
  if (kind === "fake") return new FakeIdentityProvider(env.GOOGLE_REDIRECT_URI);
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
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  identity: IdentityProvider;
  signer: TokenSigner;
}

export function createAdapters(env: Env): Adapters {
  const clock = systemClock;
  return {
    clock,
    ids: systemIds,
    mailer: createMailer(env),
    identity: createIdentityProvider(env),
    signer: new HmacTokenSigner(need(env, "SESSION_SECRET", "to sign tokens"), clock),
  };
}
