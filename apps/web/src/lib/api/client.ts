/**
 * REST client for apps/api (spec/05 §2): every request carries `Authorization: Bearer <AccessToken>` from memory ({@link accessTokens});
 * the httpOnly cookie `xom_rt` (Path=/v1/auth) is sent only to `/auth/*`. On a 401 the client refreshes once (shared within the tab and,
 * through Web Locks, across tabs) and retries.
 */

import type { AuthResult } from "@xom/protocol";
import { apiPath } from "@xom/protocol";
import { AccessTokenStore } from "#src/lib/api/access-token.ts";

/** One URL path segment from a value that came from the URL bar: never lets it add `/` or `..` to the path. */
export const seg = (v: string) => encodeURIComponent(v);

/** Địa chỉ gốc của REST API (`NEXT_PUBLIC_API_URL`, mặc định `http://localhost:3001`), không có dấu `/` cuối. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

/** Lỗi khi API trả mã không thành công: `status` là mã HTTP, `code` là mã lỗi ứng dụng (ví dụ `not_found`), `message` là câu tiếng Việt hiển thị được. */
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

/** `POST /auth/refresh` bằng cookie `xom_rt`: trả `AuthResult` mới, hoặc `null` khi không còn phiên. */
async function postRefresh(): Promise<AuthResult | null> {
  const res = await fetch(`${API_URL}${apiPath("/auth/refresh")}`, {
    method: "POST",
    credentials: "include",
  });
  return res.ok ? ((await res.json()) as AuthResult) : null;
}

/** AccessToken của tab này (chỉ trong bộ nhớ) và điều phối refresh. */
export const accessTokens = new AccessTokenStore<AuthResult>({
  refresh: postRefresh,
  get locks() {
    return typeof navigator !== "undefined" ? navigator.locks : undefined;
  },
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
});

/** Tuỳ chọn của một lời gọi API: header thêm, và `version` khi gọi endpoint `/v2` trở lên (mặc định 1, spec/05 §10). */
interface RequestOptions {
  headers?: Record<string, string>;
  version?: number;
}

/**
 * Gọi một endpoint: gắn Bearer (chờ lần refresh đang chạy nếu có), parse JSON, đổi lỗi thành {@link ApiError}.
 * 401 ở endpoint không thuộc `/auth/*`: nếu token đã đổi trong lúc chờ thì thử lại ngay, không thì refresh một lần rồi thử lại một lần.
 */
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
    // the refresh cookie only matters on /auth/* (its Path is /v1/auth); Bearer endpoints never read it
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
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, code, message, details);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
