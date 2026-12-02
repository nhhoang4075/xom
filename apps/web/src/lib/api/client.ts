import type { AuthResult } from "@xom/protocol";
import { apiPath } from "@xom/protocol";
import { AccessTokenStore } from "#src/lib/api/access-token.ts";

export const seg = (v: string) => encodeURIComponent(v);

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function postRefresh(): Promise<AuthResult | null> {
  const res = await fetch(`${API_URL}${apiPath("/auth/refresh")}`, {
    method: "POST",
    credentials: "include",
  });
  return res.ok ? ((await res.json()) as AuthResult) : null;
}

export const accessTokens = new AccessTokenStore<AuthResult>({
  refresh: postRefresh,
  get locks() {
    return typeof navigator !== "undefined" ? navigator.locks : undefined;
  },
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
});

interface RequestOptions {
  headers?: Record<string, string>;
  version?: number;
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
  retried = false,
): Promise<T> {
  const { headers = {}, version } = opts;
  const isAuth = path.startsWith("/auth/");
  const token = isAuth ? null : await accessTokens.ready();
  const res = await fetch(`${API_URL}${apiPath(path, version)}`, {
    method,
    credentials: isAuth ? "include" : "omit",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && !retried && !isAuth) {
    const now = accessTokens.current;
    if ((now && now !== token) || (await accessTokens.refresh()))
      return request<T>(method, path, body, opts, true);
  }
  if (!res.ok) {
    let code = "internal";
    let message = "Có lỗi xảy ra. Hãy thử lại.";
    let details: Record<string, unknown> | undefined;
    try {
      const j = (await res.json()) as {
        error?: { code?: string; message?: string; details?: Record<string, unknown> };
      };
      code = j.error?.code ?? code;
      message = j.error?.message ?? message;
      details = j.error?.details;
    } catch {}
    throw new ApiError(res.status, code, message, details);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
