import type { Look } from "@xom/protocol";
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz, updatedAt } from "./_common.ts";

export type LookJson = Look | Record<string, never>;

export const users = pgTable(
  "users",
  {
    id: id(),
    handle: text("handle").notNull(),
    handleChangedAt: tstz("handle_changed_at"),
    email: text("email"),
    displayName: text("display_name").notNull(),
    photoKey: text("photo_key"),
    bio: text("bio"),
    affiliation: text("affiliation"),
    skills: text("skills").array().notNull().default(sql`'{}'::text[]`),
    look: jsonb<LookJson>("look").notNull().default(sql`'{}'::jsonb`),
    guestExpiresAt: tstz("guest_expires_at"),
    deletionRequestedAt: tstz("deletion_requested_at"),
    deletedAt: tstz("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("users_handle_key").on(t.handle),
    uniqueIndex("users_email_key").on(t.email),
    check("users_handle_format", sql`${t.handle} ~ '^[a-z0-9_]{3,30}$'`),
    check("users_email_lower", sql`${t.email} IS NULL OR ${t.email} = lower(${t.email})`),
    check(
      "users_email_present",
      sql`${t.deletedAt} IS NOT NULL OR ${t.guestExpiresAt} IS NOT NULL OR ${t.email} IS NOT NULL`,
    ),
    check("users_guest_email_absent", sql`${t.guestExpiresAt} IS NULL OR ${t.email} IS NULL`),
    check("users_display_name_len", sql`char_length(${t.displayName}) BETWEEN 1 AND 50`),
    check("users_bio_len", sql`${t.bio} IS NULL OR char_length(${t.bio}) <= 500`),
    check(
      "users_affiliation_len",
      sql`${t.affiliation} IS NULL OR char_length(${t.affiliation}) BETWEEN 1 AND 80`,
    ),
    check("users_skills_count", sql`cardinality(${t.skills}) <= 8`),
  ],
);

export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  settings: jsonb<Record<string, unknown>>("settings").notNull().default(sql`'{}'::jsonb`),
  version: integer("version").notNull().default(1),
  updatedAt: updatedAt(),
});

export const authIdentities = pgTable(
  "auth_identities",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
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

export const loginTokens = pgTable(
  "login_tokens",
  {
    id: id(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull(),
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

export const connectionTokens = pgTable(
  "connection_tokens",
  {
    id: id(),
    tokenHash: text("token_hash").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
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

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    operationId: text("operation_id").notNull(),
    bodyHash: text("body_hash").notNull(),
    statusCode: integer("status_code"),
    response: jsonb<unknown>("response"),
    createdAt: createdAt(),
    completedAt: tstz("completed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.key] }),
    index("idempotency_keys_created_idx").on(t.createdAt),
    check("idempotency_keys_key_len", sql`char_length(${t.key}) BETWEEN 8 AND 64`),
  ],
);
