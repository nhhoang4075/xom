import { schema } from "@xom/db";
import { and, count, eq, gt, isNull, max, sql } from "drizzle-orm";
import { finishLogin, type LoginOutcome, upsertUser } from "#src/auth/login.ts";
import { safeRedirectPath } from "#src/auth/redirect-path.ts";
import type { Deps } from "#src/shared/deps.ts";
import { gone } from "#src/shared/errors.ts";
import { sha256Hex } from "#src/shared/hash.ts";
import { addSeconds } from "#src/shared/time.ts";

const { loginTokens } = schema;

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

export async function consumeMagicLink(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer">,
  input: { token: string; userAgent?: string | null },
): Promise<LoginOutcome> {
  const now = deps.clock.now();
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
