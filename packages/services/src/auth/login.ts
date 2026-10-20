import { schema } from "@xom/db";
import type { AuthResult } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import { authResult } from "#src/auth/access-tokens.ts";
import { createSession, type IssuedSession } from "#src/auth/refresh-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, isUniqueViolation } from "#src/shared/errors.ts";
import type { UserRow } from "#src/users/profile.ts";

const { users, authIdentities } = schema;

/**
 * Kết quả một lần đăng nhập thành công: user, phiên mới (để đặt cookie), `AuthResult` và đường dẫn web nên mở tiếp.
 */
export interface LoginOutcome {
  user: UserRow;
  session: IssuedSession;
  auth: AuthResult;
  /** Relative path the web should open next (from the login request), or null. */
  redirectPath: string | null;
}

function handleBase(email: string, name: string | null): string {
  const raw = (email.split("@")[0] ?? name ?? "user").toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const trimmed = raw.replace(/^_+|_+$/g, "").slice(0, 24);
  return trimmed.length >= 3 ? trimmed : `${trimmed || "user"}_xom`.slice(0, 24);
}

export interface Candidate {
  provider: "google" | "email";
  subject: string;
  email: string;
  name: string | null;
}

/** Find or create the user behind a verified login. Linking an identity to an existing account is by verified email. */
export async function upsertUser(
  deps: Pick<Deps, "db" | "clock" | "ids">,
  c: Candidate,
  attempt = 0,
): Promise<UserRow> {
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

export async function finishLogin(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer">,
  user: UserRow,
  userAgent: string | null | undefined,
  redirectPath: string | null,
): Promise<LoginOutcome> {
  const session = await createSession(deps, user.id, { userAgent });
  return { user, session, auth: await authResult(deps, user), redirectPath };
}
