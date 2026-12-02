export type Env = Record<string, string | undefined>;
export type AppEnv = "dev" | "test" | "production";

const MIN_SECRET_LENGTH = 32;

export function need(env: Env, name: string, why: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is required ${why}`);
  return v;
}

export function appEnv(env: Env): AppEnv {
  const v = env.APP_ENV;
  if (v === undefined || v === "") return "production";
  if (v === "dev" || v === "test" || v === "production") return v;
  throw new Error(`Unknown APP_ENV "${v}" (expected dev, test or production)`);
}

export const isLocal = (env: Env) => appEnv(env) !== "production";

export function requireSecret(env: Env, name: string): string {
  const v = need(env, name, "to sign tokens");
  if (!isLocal(env) && v.length < MIN_SECRET_LENGTH)
    throw new Error(`${name} must be at least ${MIN_SECRET_LENGTH} characters when APP_ENV=production`);
  if (v.length < 16) throw new Error(`${name} must be at least 16 characters`);
  return v;
}
