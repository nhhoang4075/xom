/**
 * REST client for apps/api. The session is the httpOnly cookie `xom_rt` (credentials: "include"); on a 401 we
 * try `POST /auth/refresh` once (refresh tokens rotate, so concurrent refreshes share one call) and retry.
 */
import type {
  AuthResult,
  ConnectionTokenResponse,
  Invite,
  InvitePreview,
  Me,
  Member,
  Space,
} from "@xom/protocol";

type Out<T extends { _output: unknown }> = T["_output"];
export type MeDto = Out<typeof Me>;
export type SpaceDto = Out<typeof Space>;
export type MemberDto = Out<typeof Member>;
export type InviteDto = Out<typeof Invite>;
export type InvitePreviewDto = Out<typeof InvitePreview>;
export type AuthResultDto = Out<typeof AuthResult>;
export type ConnectionTokenDto = Out<typeof ConnectionTokenResponse>;

/** One URL path segment from a value that came from the URL bar: never lets it add `/` or `..` to the path. */
const seg = (v: string) => encodeURIComponent(v);

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;

function refreshOnce(): Promise<boolean> {
  refreshing ??= fetch(`${API_URL}/v1/auth/refresh`, { method: "POST", credentials: "include" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  retried = false,
): Promise<T> {
  const res = await fetch(`${API_URL}/v1${path}`, {
    method,
    credentials: "include",
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && !retried && !path.startsWith("/auth/")) {
    if (await refreshOnce()) return request<T>(method, path, body, headers, true);
  }
  if (!res.ok) {
    let code = "internal";
    let message = "Có lỗi xảy ra. Hãy thử lại.";
    try {
      const j = (await res.json()) as { error?: { code?: string; message?: string } };
      code = j.error?.code ?? code;
      message = j.error?.message ?? message;
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, code, message);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  startEmail: (email: string, redirectPath?: string) =>
    request<void>("POST", "/auth/email/start", {
      email,
      // TODO(HumanCheck): Turnstile widget; the API does not verify it yet
      humanCheckToken: "dev",
      ...(redirectPath ? { redirectPath } : {}),
    }),
  verifyEmail: (token: string) => request<AuthResultDto>("POST", "/auth/email/verify", { token }),
  logout: () => request<void>("POST", "/auth/logout"),
  googleStartUrl: (redirectPath = "/") =>
    `${API_URL}/v1/auth/google/start?redirectPath=${encodeURIComponent(redirectPath)}`,
  me: () => request<MeDto>("GET", "/me"),
  mySpaces: () => request<{ items: { space: SpaceDto }[] }>("GET", "/me/spaces"),
  createSpace: (name: string) =>
    request<SpaceDto>(
      "POST",
      "/spaces",
      { name, templateKey: "team_office", visibility: "private" },
      { "Idempotency-Key": crypto.randomUUID() },
    ),
  space: (spaceId: string) => request<SpaceDto>("GET", `/spaces/${seg(spaceId)}`),
  members: (spaceId: string) =>
    request<{ items: MemberDto[] }>("GET", `/spaces/${seg(spaceId)}/members?limit=100`),
  createInvite: (spaceId: string) => request<InviteDto>("POST", `/spaces/${seg(spaceId)}/invites`, {}),
  invitePreview: (code: string) => request<InvitePreviewDto>("GET", `/invites/${encodeURIComponent(code)}`),
  acceptInvite: (code: string) => request<MemberDto>("POST", `/invites/${encodeURIComponent(code)}/accept`),
  connectionToken: (spaceId: string) =>
    request<ConnectionTokenDto>("POST", "/connection-tokens", { spaceId }),
};
