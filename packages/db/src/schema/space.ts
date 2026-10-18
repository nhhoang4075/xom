import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz } from "./_common.ts";
import { roleEnum, spaceVisibilityEnum, zoneModeEnum, zonePrivacyEnum } from "./enums.ts";
import { users } from "./identity.ts";

export const spaces = pgTable(
  "spaces",
  {
    id: id(),
    // pretty link xom.app/<slug> (cấp xóm 3+); null = only /s/<id>
    slug: text("slug"),
    name: text("name").notNull(),
    description: text("description"),
    visibility: spaceVisibilityEnum("visibility").notNull().default("private"),
    templateKey: text("template_key").notNull(),
    templateVersion: integer("template_version").notNull().default(1),
    photoKey: text("photo_key"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    deletedAt: tstz("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("spaces_slug_key").on(t.slug),
    index("spaces_visibility_idx").on(t.visibility, t.createdAt).where(sql`${t.deletedAt} IS NULL`),
    check("spaces_slug_format", sql`${t.slug} IS NULL OR ${t.slug} ~ '^[a-z0-9-]{3,40}$'`),
    check("spaces_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    check("spaces_template_key_format", sql`${t.templateKey} ~ '^[a-z0-9_]+$'`),
  ],
);

/** MemberSettings live in `settings` (only non-default values). Exactly one owner per space (trigger, migration 0001). */
export const spaceMembers = pgTable(
  "space_members",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull().default("member"),
    settings: jsonb<Record<string, unknown>>("settings").notNull().default(sql`'{}'::jsonb`),
    inviteId: uuid("invite_id").references((): AnyPgColumn => spaceInvites.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.userId] }),
    index("space_members_user_idx").on(t.userId),
    uniqueIndex("space_members_one_owner").on(t.spaceId).where(sql`${t.role} = 'owner'`),
  ],
);

export const spaceInvites = pgTable(
  "space_invites",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    role: roleEnum("role").notNull().default("member"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    maxUses: integer("max_uses"),
    useCount: integer("use_count").notNull().default(0),
    expiresAt: tstz("expires_at"),
    revokedAt: tstz("revoked_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("space_invites_code_key").on(t.code),
    index("space_invites_space_idx").on(t.spaceId),
    check("space_invites_role_not_owner", sql`${t.role} <> 'owner'`),
    check(
      "space_invites_uses",
      sql`${t.useCount} >= 0 AND (${t.maxUses} IS NULL OR ${t.useCount} <= ${t.maxUses})`,
    ),
  ],
);

/** Per-space settings of a zone drawn in the template (Tiled object `zone:<key>`). */
export const zones = pgTable(
  "zones",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneKey: text("zone_key").notNull(),
    name: text("name").notNull(),
    privacy: zonePrivacyEnum("privacy").notNull().default("open"),
    mode: zoneModeEnum("mode").notNull().default("talk"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("zones_space_key_key").on(t.spaceId, t.zoneKey),
    // target for composite FKs (zone_id, space_id) so a child row can never point at another space's zone
    unique("zones_id_space_key").on(t.id, t.spaceId),
    check("zones_key_format", sql`${t.zoneKey} ~ '^[a-z0-9-]+$'`),
    check("zones_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 40`),
  ],
);

/** Allow-list for `private` zones. */
export const zoneAccess = pgTable(
  "zone_access",
  {
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => zones.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    grantedBy: uuid("granted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.zoneId, t.userId] }), index("zone_access_user_idx").on(t.userId)],
);
