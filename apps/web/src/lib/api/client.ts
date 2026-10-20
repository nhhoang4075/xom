/**
 * REST client for apps/api: base URL, `ApiError`, and the request function. The session is the httpOnly cookie `xom_rt` (credentials: "include"); on a 401 we
 * try `POST /auth/refresh` once (refresh tokens rotate, so concurrent refreshes share one call) and retry.
 */

import { apiPath } from "@xom/protocol";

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

let refreshing: Promise<boolean> | null = null;

function refreshOnce(): Promise<boolean> {
  refreshing ??= fetch(`${API_URL}${apiPath("/auth/refresh")}`, { method: "POST", credentials: "include" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Tuỳ chọn của một lời gọi API: header thêm, và `version` khi gọi endpoint `/v2` trở lên (mặc định 1, spec/05 §10). */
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
  const res = await fetch(`${API_URL}${apiPath(path, version)}`, {
    method,
    credentials: "include",
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && !retried && !path.startsWith("/auth/")) {
    if (await refreshOnce()) return request<T>(method, path, body, opts, true);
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
