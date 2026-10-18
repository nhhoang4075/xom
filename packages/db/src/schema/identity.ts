import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz, updatedAt } from "./_common.ts";

/** Look = layer -> catalog itemKey (or base variant key). Validated by protocol schema. */
export type LookJson = Partial<Record<string, string>>;

export const users = pgTable(
  "users",
  {
    id: id(),
    handle: text("handle").notNull(),
    // null only after account deletion (tombstone)
    email: text("email"),
    displayName: text("display_name").notNull(),
    photoKey: text("photo_key"),
    bio: text("bio"),
    look: jsonb<LookJson>("look").notNull().default(sql`'{}'::jsonb`),
    // account deletion: requested -> purged after grace period (spec/06-data.md §Xoá dữ liệu)
    deletionRequestedAt: tstz("deletion_requested_at"),
    deletedAt: tstz("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("users_handle_key").on(t.handle),
    uniqueIndex("users_email_key").on(t.email),
    check("users_handle_format", sql`${t.handle} ~ '^[a-z0-9_]{3,30}$'`),
    check("users_email_lower", sql`${t.email} IS NULL OR ${t.email} = lower(${t.email})`),
    check("users_email_present", sql`${t.deletedAt} IS NOT NULL OR ${t.email} IS NOT NULL`),
    check("users_display_name_len", sql`char_length(${t.displayName}) BETWEEN 1 AND 50`),
    check("users_bio_len", sql`${t.bio} IS NULL OR char_length(${t.bio}) <= 500`),
  ],
);

/** UserSettings: only values that differ from defaults (defaults live in code). */
export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  settings: jsonb<Record<string, unknown>>("settings").notNull().default(sql`'{}'::jsonb`),
  version: integer("version").notNull().default(1),
  updatedAt: updatedAt(),
});

/** Login methods. provider (đề xuất): 'google' | 'email' (magic link). No passwords stored. */
export const authIdentities = pgTable(
  "auth_identities",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    // Google `sub`, or the lower-cased email for magic link
    providerSubject: text("provider_subject").notNull(),
    lastUsedAt: tstz("last_used_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("auth_identities_provider_subject_key").on(t.provider, t.providerSubject),
    uniqueIndex("auth_identities_user_provider_key").on(t.userId, t.provider),
    check("auth_identities_provider", sql`${t.provider} IN ('google', 'email')`),
  ],
);

/** Rotating refresh tokens. Only the SHA-256 hash is stored. Reuse of a rotated token revokes the family. */
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    familyId: uuid("family_id").notNull(),
    userAgent: text("user_agent"),
    expiresAt: tstz("expires_at").notNull(),
    rotatedAt: tstz("rotated_at"),
    revokedAt: tstz("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("refresh_tokens_token_hash_key").on(t.tokenHash),
    index("refresh_tokens_user_idx").on(t.userId),
    index("refresh_tokens_family_idx").on(t.familyId),
    index("refresh_tokens_expires_idx").on(t.expiresAt),
  ],
);

/**
 * Magic-link tokens. Only the SHA-256 hash is stored; the link carries the raw token.
 * Single use (`consumed_at` set by an atomic UPDATE ... WHERE consumed_at IS NULL), short-lived.
 */
export const loginTokens = pgTable(
  "login_tokens",
  {
    id: id(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull(),
    // where the web should go after login (relative path)
    redirectPath: text("redirect_path"),
    expiresAt: tstz("expires_at").notNull(),
    consumedAt: tstz("consumed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("login_tokens_token_hash_key").on(t.tokenHash),
    index("login_tokens_email_idx").on(t.email, t.createdAt),
    index("login_tokens_expires_idx").on(t.expiresAt),
    check("login_tokens_email_lower", sql`${t.email} = lower(${t.email})`),
  ],
);

/**
 * Token for opening the world WebSocket (`?token=`). Opaque random value, only the SHA-256 hash is stored.
 * Single use + 30 s: world consumes it with an atomic UPDATE ... WHERE consumed_at IS NULL AND expires_at > now.
 * Written by api (insert); world sets `consumed_at` (column-level exception, spec/03 §5).
 */
export const connectionTokens = pgTable(
  "connection_tokens",
  {
    id: id(),
    tokenHash: text("token_hash").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // no FK to spaces on purpose: rows are tiny and short-lived; membership is re-checked on consume
    spaceId: uuid("space_id").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    consumedAt: tstz("consumed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("connection_tokens_token_hash_key").on(t.tokenHash),
    index("connection_tokens_expires_idx").on(t.expiresAt),
  ],
);
