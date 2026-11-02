import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz, updatedAt } from "./_common.ts";

/**
 * JSON của `users.look`: diện mạo (Look, spec/13 mục 6), `{}` khi chưa chọn. Hình dạng do `Look` của protocol kiểm tra, DB chỉ lưu.
 */
export type LookJson = Record<string, unknown>;

/**
 * Bảng `users`: một dòng là một tài khoản Xóm (hồ sơ nằm luôn ở đây). Ghi bởi api (spec/03 §5).
 * - `handle`: duy nhất, 3-30 ký tự `[a-z0-9_]`
 * - `email`: duy nhất, chữ thường; null chỉ sau khi xoá tài khoản (bia mộ)
 * - `look`: diện mạo (jsonb), `{}` nghĩa là chưa chọn (cần onboarding)
 * - `deletion_requested_at` / `deleted_at`: xoá tài khoản theo hai bước (yêu cầu, rồi xoá sau thời gian chờ)
 */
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

/**
 * Bảng `user_settings`: UserSettings của một tài khoản, đi theo user sang mọi máy. Mỗi user một dòng; ghi bởi api.
 * `settings` chỉ lưu giá trị khác mặc định (mặc định nằm trong code); `version` là phiên bản định dạng.
 */
export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  settings: jsonb<Record<string, unknown>>("settings").notNull().default(sql`'{}'::jsonb`),
  version: integer("version").notNull().default(1),
  updatedAt: updatedAt(),
});

/**
 * Bảng `auth_identities`: một cách đăng nhập của một user (Google hoặc magic link `email`). Không lưu mật khẩu. Ghi bởi api.
 * - `provider`: `google` hoặc `email` (có CHECK)
 * - `provider_subject`: `sub` của Google, hoặc email chữ thường với magic link
 * - duy nhất theo `(provider, provider_subject)` và theo `(user_id, provider)`
 */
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

/**
 * Bảng `refresh_tokens`: mỗi dòng là một phiên đăng nhập (RefreshToken trong cookie `xom_rt`). Ghi bởi api (spec/05 §2).
 * - `token_hash`: chỉ lưu SHA-256, không lưu token gốc
 * - `family_id`: các lần xoay vòng của một phiên chung họ; dùng lại token đã xoay (`rotated_at`) thì thu hồi cả họ (`revoked_at`)
 */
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
 * Bảng `login_tokens`: token magic link. Ghi bởi api.
 * - chỉ lưu SHA-256 (`token_hash`); link mang token gốc
 * - dùng một lần: `consumed_at` được đặt bằng UPDATE nguyên tử `WHERE consumed_at IS NULL`; sống ngắn (`expires_at`)
 * - `redirect_path`: đường dẫn tương đối web mở tiếp sau khi đăng nhập
 * - `(email, created_at)` có index để đếm giới hạn magic link mỗi giờ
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
 * Bảng `connection_tokens`: ConnectionToken để mở WebSocket tới world. Mỗi dòng một token, ngắn hạn.
 * - api INSERT; world là app duy nhất ghi thêm cột `consumed_at` (ngoại lệ cấp cột, spec/03 §5)
 * - chỉ lưu SHA-256; dùng một lần, sống 30 giây: world tiêu bằng UPDATE nguyên tử `WHERE consumed_at IS NULL AND expires_at > now`
 * - `space_id` cố ý không có khoá ngoại: dòng nhỏ và sống ngắn, tư cách thành viên được kiểm lại lúc tiêu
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

/**
 * Bảng `idempotency_keys`: lưu kết quả request có `Idempotency-Key` (spec/05 §5, spec/06 §2), trừ thao tác Xu (dùng `ledger_entries.idempotency_key`).
 * Ghi bởi api.
 * - PK `(user_id, key)`: INSERT giữ chỗ trước khi chạy thao tác, ghi `status_code`/`response`/`completed_at` trong cùng transaction.
 * - `operation_id`: endpoint gắn với key (cùng key, endpoint khác trả 409 `idempotency_conflict`).
 * - `body_hash`: SHA-256 của body đã chuẩn hoá (cùng key, body khác trả 409 `idempotency_conflict`).
 * - `status_code`, `response`: mã HTTP và body JSON phát lại khi client gọi lại cùng key.
 * - `completed_at`: thời điểm hoàn thành (null = đang chạy).
 */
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
