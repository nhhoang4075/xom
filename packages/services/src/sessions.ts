import { schema } from "@xom/db";
import { and, eq, isNull } from "drizzle-orm";
import { addSeconds, type Deps } from "./deps.ts";
import type { AuthResult } from "./dto.ts";
import { unauthenticated } from "./errors.ts";
import { sha256Hex } from "./hash.ts";
import { getUserById, toMe } from "./users.ts";

const { refreshTokens } = schema;

/**
 * Phiên đăng nhập vừa cấp, gồm token gốc để đặt vào cookie, user và hạn dùng.
 * Phiên là một dòng `refresh_tokens`: giá trị ngẫu nhiên trong cookie httpOnly `xom_rt`, DB chỉ lưu SHA-256. Tra cứu không xoay token; `refreshSession` mới xoay và phát hiện dùng lại (spec/05 §2).
 */
export interface IssuedSession {
  token: string;
  userId: string;
  expiresAt: Date;
}

/**
 * Cấp phiên mới: sinh token ngẫu nhiên 256-bit, lưu băm SHA-256 vào `refresh_tokens` cùng `familyId` (cùng họ khi xoay), `userAgent` cắt còn 300 ký tự và hạn `sessionTtlSeconds`.
 */
export async function createSession(
  deps: Deps,
  userId: string,
  opts: { userAgent?: string | null; familyId?: string } = {},
): Promise<IssuedSession> {
  const token = deps.ids.token(32);
  const expiresAt = addSeconds(deps.clock.now(), deps.config.sessionTtlSeconds);
  await deps.db.insert(refreshTokens).values({
    id: deps.ids.uuid(),
    userId,
    tokenHash: await sha256Hex(token),
    familyId: opts.familyId ?? deps.ids.uuid(),
    userAgent: opts.userAgent?.slice(0, 300) ?? null,
    expiresAt,
  });
  return { token, userId, expiresAt };
}

/**
 * Id user đằng sau cookie phiên còn sống, hoặc `null` nếu token không có, đã xoay, đã thu hồi, hết hạn hoặc user đã bị xoá.
 */
export async function getSessionUserId(deps: Deps, token: string): Promise<string | null> {
  const [row] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, await sha256Hex(token)))
    .limit(1);
  if (!row || row.revokedAt || row.rotatedAt || row.expiresAt <= deps.clock.now()) return null;
  const user = await getUserById(deps, row.userId);
  return user ? user.id : null;
}

/** Đăng xuất: thu hồi cả họ token (`familyId`) của token này. Token lạ thì bỏ qua, không lỗi. */
export async function revokeSession(deps: Deps, token: string): Promise<void> {
  const [row] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, await sha256Hex(token)))
    .limit(1);
  if (!row) return;
  await revokeFamily(deps, row.familyId);
}

async function revokeFamily(deps: Deps, familyId: string): Promise<void> {
  await deps.db
    .update(refreshTokens)
    .set({ revokedAt: deps.clock.now() })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
}

/**
 * Xoay phiên: đổi cookie cũ lấy cookie mới và cấp AccessToken mới (`POST /auth/refresh`).
 * Đánh dấu `rotatedAt` bằng một UPDATE nguyên tử nên chỉ một lệnh gọi đồng thời xoay được. Dùng lại token đã xoay thì thu hồi cả họ (nghi bị đánh cắp) rồi ném `unauthenticated`; token hết hạn, đã thu hồi hoặc user bị xoá cũng `unauthenticated`.
 */
export async function refreshSession(
  deps: Deps,
  token: string,
  userAgent?: string | null,
): Promise<{ session: IssuedSession; auth: AuthResult }> {
  const now = deps.clock.now();
  const hash = await sha256Hex(token);
  // atomic claim: only one concurrent caller can rotate a given token
  const [claimed] = await deps.db
    .update(refreshTokens)
    .set({ rotatedAt: now })
    .where(
      and(
        eq(refreshTokens.tokenHash, hash),
        isNull(refreshTokens.rotatedAt),
        isNull(refreshTokens.revokedAt),
      ),
    )
    .returning();
  if (!claimed || claimed.expiresAt <= now) {
    const [old] = await deps.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash))
      .limit(1);
    if (old?.rotatedAt) await revokeFamily(deps, old.familyId);
    throw unauthenticated("Phiên đăng nhập không còn hiệu lực.");
  }
  const user = await getUserById(deps, claimed.userId);
  if (!user) throw unauthenticated();
  const session = await createSession(deps, user.id, { userAgent, familyId: claimed.familyId });
  return { session, auth: await authResult(deps, user) };
}

/**
 * Ký AccessToken (HMAC, hạn `accessTokenTtlSeconds`) cho user; trả token và thời điểm hết hạn dạng ISO.
 */
export async function issueAccessToken(
  deps: Deps,
  userId: string,
): Promise<{ accessToken: string; accessTokenExpiresAt: string }> {
  const ttl = deps.config.accessTokenTtlSeconds;
  return {
    accessToken: await deps.signer.sign({ k: "access", sub: userId }, ttl),
    accessTokenExpiresAt: addSeconds(deps.clock.now(), ttl).toISOString(),
  };
}

/**
 * Kiểm AccessToken: trả `userId` nếu chữ ký và hạn đúng, loại token là `access` và user còn tồn tại; không thì `null`.
 */
export async function verifyAccessToken(deps: Deps, token: string): Promise<string | null> {
  const p = await deps.signer.verify(token);
  if (!p || p.k !== "access" || typeof p.sub !== "string") return null;
  return (await getUserById(deps, p.sub)) ? p.sub : null;
}

/** Dựng `AuthResult` (AccessToken mới + hồ sơ `Me`) cho một user. */
export async function authResult(deps: Deps, user: NonNullable<Awaited<ReturnType<typeof getUserById>>>) {
  return { ...(await issueAccessToken(deps, user.id)), user: toMe(user) } satisfies AuthResult;
}

/**
 * Xác định người gọi: thử Bearer AccessToken trước, rồi tới cookie phiên. Trả `userId` hoặc `null` nếu không có thông tin hợp lệ.
 */
export async function authenticate(
  deps: Deps,
  creds: { sessionToken?: string | null; bearer?: string | null },
): Promise<string | null> {
  if (creds.bearer) {
    const id = await verifyAccessToken(deps, creds.bearer);
    if (id) return id;
  }
  if (creds.sessionToken) return getSessionUserId(deps, creds.sessionToken);
  return null;
}
