import { schema } from "@xom/db";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { addSeconds, type Deps } from "./deps.ts";
import type { AuthResult } from "./dto.ts";
import { AppError, forbidden, gone, isUniqueViolation } from "./errors.ts";
import { sha256Hex } from "./hash.ts";
import { authResult, createSession, type IssuedSession, revokeSession } from "./sessions.ts";
import type { UserRow } from "./users.ts";

const { users, authIdentities, loginTokens } = schema;

export interface LoginOutcome {
  user: UserRow;
  session: IssuedSession;
  auth: AuthResult;
  /** Relative path the web should open next (from the login request), or null. */
  redirectPath: string | null;
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const UNSAFE_CHARS = /[\x00-\x1f\x7f\s]/;

/**
 * Open-redirect guard. Resolves `p` against the web origin the way a browser would and accepts it only if it
 * stays on that origin; returns just `pathname + search + hash`.
 */
export function safeRedirectPath(p: string | null | undefined, webOrigin: string): string | null {
  if (!p || p.length > 200 || UNSAFE_CHARS.test(p)) return null;
  let url: URL;
  try {
    url = new URL(p, webOrigin);
  } catch {
    return null;
  }
  if (url.origin !== new URL(webOrigin).origin) return null;
  const out = url.pathname + url.search + url.hash;
  // percent-encoded control chars / whitespace (e.g. "/%09/evil.com") and protocol-relative leftovers
  try {
    if (UNSAFE_CHARS.test(decodeURIComponent(out))) return null;
  } catch {
    return null;
  }
  if (!out.startsWith("/") || out.startsWith("//")) return null;
  return out;
}

function handleBase(email: string, name: string | null): string {
  const raw = (email.split("@")[0] ?? name ?? "user").toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const trimmed = raw.replace(/^_+|_+$/g, "").slice(0, 24);
  return trimmed.length >= 3 ? trimmed : `${trimmed || "user"}_xom`.slice(0, 24);
}

interface Candidate {
  provider: "google" | "email";
  subject: string;
  email: string;
  name: string | null;
}

/** Find or create the user behind a verified login. Linking an identity to an existing account is by verified email. */
async function upsertUser(deps: Deps, c: Candidate, attempt = 0): Promise<UserRow> {
  const email = c.email.trim().toLowerCase();
  const now = deps.clock.now();
  try {
    return await deps.db.transaction(async (tx) => {
      const [ident] = await tx
        .select({ user: users })
        .from(authIdentities)
        .innerJoin(users, eq(users.id, authIdentities.userId))
        .where(and(eq(authIdentities.provider, c.provider), eq(authIdentities.providerSubject, c.subject)))
        .limit(1);
      let user = ident?.user;
      if (!user) {
        [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      }
      if (user?.deletedAt || user?.deletionRequestedAt) throw forbidden("Tài khoản này đã bị xoá.");
      if (!user) {
        const base = handleBase(email, c.name);
        let handle = base;
        for (let i = 0; i < 5; i++) {
          const [taken] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.handle, handle))
            .limit(1);
          if (!taken) break;
          handle = `${base.slice(0, 24)}_${deps.ids.uuid().replaceAll("-", "").slice(-4)}`;
        }
        [user] = await tx
          .insert(users)
          .values({
            id: deps.ids.uuid(),
            handle,
            email,
            displayName: (c.name?.trim() || email.split("@")[0] || "Bạn mới").slice(0, 50),
            look: {},
          })
          .returning();
      }
      if (!user) throw new Error("user upsert failed");
      await tx
        .insert(authIdentities)
        .values({
          id: deps.ids.uuid(),
          userId: user.id,
          provider: c.provider,
          providerSubject: c.subject,
          lastUsedAt: now,
        })
        .onConflictDoUpdate({
          target: [authIdentities.provider, authIdentities.providerSubject],
          set: { lastUsedAt: now },
        });
      return user;
    });
  } catch (e) {
    // two first logins racing on the same email/handle: the loser retries and finds the winner's row
    if (isUniqueViolation(e) && attempt < 2) return upsertUser(deps, c, attempt + 1);
    throw e;
  }
}

async function finishLogin(
  deps: Deps,
  user: UserRow,
  userAgent: string | null | undefined,
  redirectPath: string | null,
): Promise<LoginOutcome> {
  const session = await createSession(deps, user.id, { userAgent });
  return { user, session, auth: await authResult(deps, user), redirectPath };
}

// ---------- Google ----------

/** Returns the Google URL and the nonce the HTTP layer must store in a short-lived cookie to bind `state` to this browser. */
export async function startGoogleLogin(
  deps: Deps,
  input: { redirectPath?: string | undefined },
): Promise<{ url: string; nonce: string }> {
  const nonce = deps.ids.token(16);
  const state = await deps.signer.sign(
    { k: "oauth", n: nonce, r: safeRedirectPath(input.redirectPath, deps.config.webOrigin) },
    600,
  );
  return { url: deps.identity.authUrl(state), nonce };
}

export async function finishGoogleLogin(
  deps: Deps,
  input: { code: string; state: string; nonce: string | null | undefined; userAgent?: string | null },
): Promise<LoginOutcome> {
  const st = await deps.signer.verify(input.state);
  if (!st || st.k !== "oauth" || !input.nonce || st.n !== input.nonce)
    throw new AppError("bad_request", "Phiên đăng nhập Google không hợp lệ, hãy thử lại.");
  let profile: Awaited<ReturnType<typeof deps.identity.exchange>>;
  try {
    profile = await deps.identity.exchange(input.code);
  } catch {
    throw new AppError("bad_request", "Không đăng nhập được bằng Google, hãy thử lại.");
  }
  if (!profile.emailVerified) throw forbidden("Email Google này chưa được xác minh.");
  const user = await upsertUser(deps, {
    provider: "google",
    subject: profile.subject,
    email: profile.email,
    name: profile.name,
  });
  return finishLogin(
    deps,
    user,
    input.userAgent,
    typeof st.r === "string" ? safeRedirectPath(st.r, deps.config.webOrigin) : null,
  );
}

// ---------- magic link ----------

/**
 * Always succeeds from the caller's view (no account enumeration). Returns false, and sends nothing, once the
 * address has had `magicLinksPerHour` links in the last hour. Count and insert run under a per-address advisory
 * lock, so parallel requests cannot slip past the limit.
 */
export async function requestMagicLink(
  deps: Deps,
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
      .select({ n: count() })
      .from(loginTokens)
      .where(and(eq(loginTokens.email, email), gt(loginTokens.createdAt, since)));
    if ((recent?.n ?? 0) >= deps.config.magicLinksPerHour) return false;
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
  deps: Deps,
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

export async function logout(deps: Deps, sessionToken: string | null | undefined): Promise<void> {
  if (sessionToken) await revokeSession(deps, sessionToken);
}
