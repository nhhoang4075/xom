import { schema } from "@xom/db";
import { and, count, eq, gt, isNull, max, sql } from "drizzle-orm";
import { finishLogin, type LoginOutcome, upsertUser } from "#src/auth/login.ts";
import { safeRedirectPath } from "#src/auth/redirect-path.ts";
import type { Deps } from "#src/shared/deps.ts";
import { gone } from "#src/shared/errors.ts";
import { sha256Hex } from "#src/shared/hash.ts";
import { addSeconds } from "#src/shared/time.ts";

const { loginTokens } = schema;

/**
 * Xin magic link đăng nhập bằng email. Với người gọi luôn như thành công (không lộ tài khoản có tồn tại); trả `false` và không gửi mail khi địa chỉ đã đủ `magicLinksPerHour` link trong 1 giờ qua, hoặc link gần nhất mới tạo chưa được `magicLinkCooldownSeconds` giây.
 * Đếm và thêm dòng chạy dưới advisory lock theo địa chỉ nên các yêu cầu song song không lách được giới hạn. Token ngẫu nhiên 256-bit, DB chỉ lưu SHA-256 (`login_tokens`), hạn `magicLinkTtlSeconds`.
 */
export async function requestMagicLink(
  deps: Pick<Deps, "db" | "clock" | "ids" | "mailer" | "config">,
  input: { email: string; redirectPath?: string | undefined },
): Promise<boolean> {
  const email = input.email.trim().toLowerCase();
  const now = deps.clock.now();
  const token = deps.ids.token(32);
  const expiresAt = addSeconds(now, deps.config.magicLinkTtlSeconds);
  const redirectPath = safeRedirectPath(input.redirectPath, deps.config.webOrigin);
  const since = new Date(now.getTime() - 3600_000);
  const tokenHash = await sha256Hex(token);
  const allowed = await deps.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`magic:${email}`}, 0))`);
    const [recent] = await tx
      .select({ n: count(), last: max(loginTokens.createdAt) })
      .from(loginTokens)
      .where(and(eq(loginTokens.email, email), gt(loginTokens.createdAt, since)));
    if ((recent?.n ?? 0) >= deps.config.magicLinksPerHour) return false;
    // still 202 to the caller: a 429 here would tell anyone that this address just asked for a link
    if (recent?.last && now.getTime() - recent.last.getTime() < deps.config.magicLinkCooldownSeconds * 1000)
      return false;
    await tx
      .insert(loginTokens)
      .values({ id: deps.ids.uuid(), email, tokenHash, redirectPath, expiresAt, createdAt: now });
    return true;
  });
  if (!allowed) return false;
  const url = new URL("/auth/verify", deps.config.webOrigin);
  url.searchParams.set("token", token);
  await deps.mailer.sendMagicLink({ to: email, url: url.toString(), expiresAt });
  return true;
}

/**
 * Dùng magic link để đăng nhập: chỉ một lần và còn hạn.
 * Một UPDATE duy nhất đặt `consumedAt` kèm điều kiện chưa dùng và chưa hết hạn, nên hai người bấm cùng lúc chỉ một thành công. Link sai, đã dùng hoặc hết hạn thì `gone`; thành công thì tìm hoặc tạo user (danh tính `email`) và cấp phiên.
 */
export async function consumeMagicLink(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer">,
  input: { token: string; userAgent?: string | null },
): Promise<LoginOutcome> {
  const now = deps.clock.now();
  // single use: exactly one caller can flip consumed_at; expiry is checked in the same statement
  const [row] = await deps.db
    .update(loginTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(loginTokens.tokenHash, await sha256Hex(input.token)),
        isNull(loginTokens.consumedAt),
        gt(loginTokens.expiresAt, now),
      ),
    )
    .returning();
  if (!row) throw gone("Link đăng nhập đã hết hạn hoặc đã được dùng. Hãy xin link mới.");
  const user = await upsertUser(deps, {
    provider: "email",
    subject: row.email,
    email: row.email,
    name: null,
  });
  return finishLogin(deps, user, input.userAgent, row.redirectPath);
}
