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
import {
  joinPolicyEnum,
  joinRequestStateEnum,
  roleEnum,
  spaceVisibilityEnum,
  zoneModeEnum,
  zonePrivacyEnum,
} from "./enums.ts";
import { users } from "./identity.ts";

/**
 * Bảng `spaces`: một dòng là một xóm (Space). Ghi bởi api.
 * - `slug`: link đẹp `xom.app/<slug>` (cấp xóm 3+), null thì chỉ có `/s/<id>`; duy nhất, 3-40 ký tự `[a-z0-9-]`
 * - `visibility`: public / unlisted / private (mặc định private)
 * - `template_key` / `template_version`: mẫu xóm dùng để tạo
 * - `deleted_at`: xoá mềm
 */
export const spaces = pgTable(
  "spaces",
  {
    id: id(),
    // pretty link xom.app/<slug> (cấp xóm 3+); null = only /s/<id>
    slug: text("slug"),
    name: text("name").notNull(),
    description: text("description"),
    visibility: spaceVisibilityEnum("visibility").notNull().default("private"),
    joinPolicy: joinPolicyEnum("join_policy").notNull().default("open"),
    timezone: text("timezone"),
    timezoneChangedAt: tstz("timezone_changed_at"),
    pendingTimezone: text("pending_timezone"),
    timezoneEffectiveAt: tstz("timezone_effective_at"),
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
    check(
      "spaces_pending_timezone_pair",
      sql`(${t.pendingTimezone} IS NULL) = (${t.timezoneEffectiveAt} IS NULL)`,
    ),
    uniqueIndex("spaces_slug_key").on(t.slug),
    index("spaces_visibility_idx").on(t.visibility, t.createdAt).where(sql`${t.deletedAt} IS NULL`),
    index("spaces_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    check("spaces_slug_format", sql`${t.slug} IS NULL OR ${t.slug} ~ '^[a-z0-9-]{3,40}$'`),
    check("spaces_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
    check("spaces_template_key_format", sql`${t.templateKey} ~ '^[a-z0-9_]+$'`),
  ],
);

/**
 * Bảng `space_members`: một user là thành viên của một xóm (khoá chính `(space_id, user_id)`). Ghi bởi api.
 * - `role`: vai trò; mỗi xóm đúng một `owner` (index duy nhất từng phần + trigger ở migration 0001)
 * - `settings`: MemberSettings, chỉ giá trị khác mặc định
 * - `invite_id`: lời mời đã dùng để vào (null nếu xoá lời mời hoặc là chủ xóm)
 */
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
    settingsVersion: integer("settings_version").notNull().default(0),
    inviteId: uuid("invite_id").references((): AnyPgColumn => spaceInvites.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.userId] }),
    index("space_members_user_idx").on(t.userId),
    uniqueIndex("space_members_one_owner").on(t.spaceId).where(sql`${t.role} = 'owner'`),
  ],
);

export const joinRequests = pgTable(
  "join_requests",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    state: joinRequestStateEnum("state").notNull().default("pending"),
    createdAt: createdAt(),
    resolvedAt: tstz("resolved_at"),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("join_requests_one_pending").on(t.spaceId, t.userId).where(sql`${t.state} = 'pending'`),
    index("join_requests_space_state_idx").on(t.spaceId, t.state, t.createdAt, t.id),
    index("join_requests_user_space_idx").on(t.userId, t.spaceId, t.createdAt, t.id),
    check("join_requests_resolved", sql`(${t.state} = 'pending') = (${t.resolvedAt} IS NULL)`),
    check("join_requests_pending_actor", sql`${t.state} <> 'pending' OR ${t.resolvedBy} IS NULL`),
  ],
);

/**
 * Bảng `space_invites`: lời mời (Invite) vào xóm bằng link hoặc mã. Ghi bởi api.
 * - `code`: mã duy nhất
 * - `role`: vai trò người nhận được, không bao giờ là `owner`
 * - `max_uses` (null = không giới hạn) và `use_count`, luôn `use_count <= max_uses`
 * - `expires_at`, `revoked_at`: hết hạn / thu hồi
 */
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

/**
 * Bảng `zones`: cài đặt theo từng xóm của một zone (phòng) vẽ trong template (object Tiled `zone:<key>`). Ghi bởi api.
 * - `zone_key`: khoá zone trong bản đồ, duy nhất trong xóm
 * - `name`: tên phòng do xóm đặt (1-40 ký tự)
 * - `privacy`: open / private; `mode`: talk / quiet / stage
 * - ràng buộc duy nhất `(id, space_id)` làm đích cho khoá ngoại ghép, để bảng con không trỏ nhầm sang zone của xóm khác
 */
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
    uniqueIndex("zones_space_name_key").on(t.spaceId, sql`lower(${t.name})`),
    // target for composite FKs (zone_id, space_id) so a child row can never point at another space's zone
    unique("zones_id_space_key").on(t.id, t.spaceId),
    check("zones_key_format", sql`${t.zoneKey} ~ '^[a-z0-9-]+$'`),
    check("zones_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 40`),
  ],
);

/**
 * Bảng `zone_access`: danh sách được phép vào zone `private` (khoá chính `(zone_id, user_id)`). Ghi bởi api.
 * `granted_by` là người cấp quyền (null nếu người đó bị xoá).
 */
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
