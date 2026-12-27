import type { z } from "zod";

export const RATE_LIMIT_WINDOW_SECONDS = { minute: 60, hour: 3600, day: 86400 } as const;
export type RateLimitWindow = keyof typeof RATE_LIMIT_WINDOW_SECONDS;

export const RATE_LIMIT_SCOPES = ["user", "ip", "email", "token", "user_in_space"] as const;
export type RateLimitScope = (typeof RATE_LIMIT_SCOPES)[number];

type RateLimitRuleBase = { limit: number; window: RateLimitWindow };
export type RateLimitRule =
  | (RateLimitRuleBase & { scope: "email"; distinctBy?: never; onLimit?: "continue" })
  | (RateLimitRuleBase & {
      scope: Exclude<RateLimitScope, "ip" | "email">;
      distinctBy?: never;
      onLimit?: never;
    })
  | (RateLimitRuleBase & { scope: "ip"; distinctBy?: "email"; onLimit?: never });

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type AuthKind = "public" | "optional" | "user" | "refresh" | "signature";

export type Endpoint = {
  operationId: string;
  method: HttpMethod;
  path: string;
  version?: number;
  absolute?: boolean;
  deprecated?: boolean;
  replacedBy?: string;
  tag: string;
  summary: string;
  auth: AuthKind;
  permission: string;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  response: z.ZodType | null;
  status?: 200 | 201 | 202 | 204 | 302;
  idempotent?: boolean;
  contentType?: string;
  rateLimit?: readonly RateLimitRule[];
  notes?: string;
};

export const DEFAULT_API_VERSION = 1;

export function apiPath(path: string, version: number = DEFAULT_API_VERSION): string {
  return `/v${version}${path}`;
}

export function endpointPath(e: Pick<Endpoint, "path" | "version" | "absolute">): string {
  return e.absolute ? e.path : apiPath(e.path, e.version);
}

export function defineEndpoint<const E extends Endpoint>(e: E): E {
  if (e.version !== undefined && (!Number.isInteger(e.version) || e.version < 1))
    throw new Error(`${e.operationId}: version must be an integer ≥ 1`);
  if (e.absolute && e.version !== undefined)
    throw new Error(`${e.operationId}: an absolute endpoint cannot have a version`);
  if (e.deprecated && !e.replacedBy) throw new Error(`${e.operationId}: deprecated requires replacedBy`);
  return e;
}

export function validateEndpoints(entries: readonly Endpoint[]): void {
  const ids = new Set<string>();
  const urls = new Set<string>();
  for (const e of entries) {
    if (ids.has(e.operationId)) throw new Error(`duplicate operationId: ${e.operationId}`);
    ids.add(e.operationId);
    const url = `${e.method} ${endpointPath(e)}`;
    if (urls.has(url)) throw new Error(`duplicate URL: ${url}`);
    urls.add(url);
  }
}
