import { schema } from "@xom/db";
import type { AuthResult } from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import { authResult } from "#src/auth/access-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";
import { unauthenticated } from "#src/shared/errors.ts";
import { sha256Hex } from "#src/shared/hash.ts";
import { addSeconds } from "#src/shared/time.ts";
import { getUserById } from "#src/users/profile.ts";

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
  deps: Pick<Deps, "db" | "clock" | "ids" | "config">,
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
export async function getSessionUserId(
  deps: Pick<Deps, "db" | "clock">,
  token: string,
): Promise<string | null> {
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
export async function revokeSession(deps: Pick<Deps, "db" | "clock">, token: string): Promise<void> {
  const [row] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, await sha256Hex(token)))
    .limit(1);
  if (!row) return;
  await revokeFamily(deps, row.familyId);
}

async function revokeFamily(deps: Pick<Deps, "db" | "clock">, familyId: string): Promise<void> {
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
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer">,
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
