import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz } from "./_common.ts";
import {
  currencyEnum,
  dirEnum,
  itemFunctionEnum,
  itemKindEnum,
  ledgerReasonEnum,
  lookLayerEnum,
  walletOwnerEnum,
} from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

/**
 * Bảng `items`: catalog các món (Item), bản sao của `packages/core/src/catalog/{items,wearables}.ts`, upsert bởi `src/seed/items.ts`. Ghi bởi api (seed).
 * Code là nguồn sự thật; không bao giờ xoá dòng mà đặt `retired_at` để `space_items` cũ vẫn hợp lệ.
 * - `item_key`: khoá tĩnh, khoá chính
 * - `kind`: `furniture` (cần `footprint_w/h`, không có `layer`) hoặc `wearable` (cần `layer`, không có `function`)
 * - `price`: giá Xu; null = không bán (chỉ có sẵn trong template)
 * - `utility`, `scenery`: điểm cho sao xóm; `min_space_level` 1-4; `max_level` 1-3
 * - `data`: phần còn lại của catalog (sprite, giá nâng cấp, thẻ…)
 */
export const items = pgTable(
  "items",
  {
    itemKey: text("item_key").primaryKey(),
    kind: itemKindEnum("kind").notNull(),
    function: itemFunctionEnum("function"),
    layer: lookLayerEnum("layer"),
    name: text("name").notNull(),
    // null = not sold (builtin-only, e.g. cabinet, calendar)
    price: integer("price"),
    footprintW: smallint("footprint_w"),
    footprintH: smallint("footprint_h"),
    utility: smallint("utility").notNull().default(0),
    scenery: smallint("scenery").notNull().default(0),
    minSpaceLevel: smallint("min_space_level").notNull().default(1),
    maxLevel: smallint("max_level").notNull().default(1),
    // everything else from the code catalog (sprite, upgrade prices, tags…)
    data: jsonb<Record<string, unknown>>("data").notNull().default(sql`'{}'::jsonb`),
    retiredAt: tstz("retired_at"),
    ...timestamps(),
  },
  (t) => [
    check("items_key_format", sql`${t.itemKey} ~ '^[a-z0-9_]+$'`),
    check("items_price_nonneg", sql`${t.price} IS NULL OR ${t.price} >= 0`),
    check(
      "items_kind_shape",
      sql`(${t.kind} = 'furniture' AND ${t.layer} IS NULL AND ${t.footprintW} > 0 AND ${t.footprintH} > 0)
       OR (${t.kind} = 'wearable' AND ${t.layer} IS NOT NULL AND ${t.function} IS NULL)`,
    ),
    check("items_levels", sql`${t.minSpaceLevel} BETWEEN 1 AND 4 AND ${t.maxLevel} BETWEEN 1 AND 3`),
  ],
);

/**
 * Bảng `wallets`: ví Xu hoặc XP của đúng một user hoặc một xóm (quỹ xóm). Ghi bởi api và worker, chỉ qua hàm trong `packages/services/economy` (ngoại lệ duy nhất của quy tắc một service ghi, spec/03 §5).
 * - `balance`: số dư, không bao giờ âm (CHECK)
 * - `lifetime_earned`: tổng mọi lần cộng; với ví Xu của xóm, đây là cái quyết định cấp xóm
 * - duy nhất `(user_id, currency)` và `(space_id, currency)`
 */
export const wallets = pgTable(
  "wallets",
  {
    id: id(),
    ownerKind: walletOwnerEnum("owner_kind").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    currency: currencyEnum("currency").notNull(),
    balance: bigint("balance", { mode: "number" }).notNull().default(0),
    // sum of all positive deltas; for a space coin wallet this drives SpaceLevel
    lifetimeEarned: bigint("lifetime_earned", { mode: "number" }).notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("wallets_user_currency_key").on(t.userId, t.currency),
    uniqueIndex("wallets_space_currency_key").on(t.spaceId, t.currency),
    check("wallets_balance_nonneg", sql`${t.balance} >= 0`),
    check("wallets_lifetime_nonneg", sql`${t.lifetimeEarned} >= 0`),
    check(
      "wallets_owner_shape",
      sql`(${t.ownerKind} = 'user' AND ${t.userId} IS NOT NULL AND ${t.spaceId} IS NULL)
       OR (${t.ownerKind} = 'space' AND ${t.spaceId} IS NOT NULL AND ${t.userId} IS NULL)`,
    ),
  ],
);

/**
 * Bảng `ledger_entries`: sổ cái, mỗi dòng là một lần cộng/trừ ví (LedgerEntry). Chỉ ghi thêm: UPDATE bị trigger chặn (migration 0001); sửa lỗi bằng dòng đảo. Ghi bởi api và worker qua `packages/services/economy`.
 * - `delta` khác 0; `balance_after` không âm
 * - `idempotency_key`: duy nhất toàn bảng, chống ghi trùng khi thử lại
 * - `reason`: lý do (thưởng, mua, hoàn…)
 * - `ref_kind` + `ref_id`: nguyên nhân (cùng null hoặc cùng có)
 * - `actor_id`: người gây ra (người mua, người cảm ơn…); null nếu hệ thống
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: id(),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "cascade" }),
    delta: bigint("delta", { mode: "number" }).notNull(),
    balanceAfter: bigint("balance_after", { mode: "number" }).notNull(),
    reason: ledgerReasonEnum("reason").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    // what caused it: 'space_item' | 'user_item' | 'focus_session' | 'gathering' | 'thanks' | 'file' | 'meetup' | 'quest' | 'vote' …
    refKind: text("ref_kind"),
    refId: uuid("ref_id"),
    // who triggered it (buyer, thanker…); null for system
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("ledger_entries_idempotency_key").on(t.idempotencyKey),
    index("ledger_entries_wallet_idx").on(
      t.walletId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index("ledger_entries_ref_idx").on(t.refKind, t.refId),
    check("ledger_entries_delta_nonzero", sql`${t.delta} <> 0`),
    check("ledger_entries_balance_nonneg", sql`${t.balanceAfter} >= 0`),
    check("ledger_entries_ref_pair", sql`(${t.refKind} IS NULL) = (${t.refId} IS NULL)`),
    check("ledger_entries_key_len", sql`char_length(${t.idempotencyKey}) BETWEEN 8 AND 200`),
  ],
);

/**
 * Bảng `votes`: một lần bình chọn (Vote) duyệt mua lớn từ quỹ xóm (vượt ngưỡng). Ghi bởi api.
 * - `status`: open / passed / rejected / expired / cancelled; `decided_at` có khi và chỉ khi không còn `open`
 * - `required_yes`: số phiếu thuận cần có; `closes_at`: hạn bỏ phiếu
 * - mỗi `(space_id, item_key)` chỉ một bình chọn `open` tại một thời điểm
 * - `space_item_id`: đồ vật được tạo khi thông qua
 */
export const votes = pgTable(
  "votes",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    itemKey: text("item_key")
      .notNull()
      .references(() => items.itemKey),
    price: integer("price").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    // (đề xuất) 'open' | 'passed' | 'rejected' | 'expired' | 'cancelled'
    status: text("status").notNull().default("open"),
    requiredYes: integer("required_yes").notNull(),
    closesAt: tstz("closes_at").notNull(),
    decidedAt: tstz("decided_at"),
    spaceItemId: uuid("space_item_id").references((): AnyPgColumn => spaceItems.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    index("votes_space_idx").on(t.spaceId, t.createdAt.desc().nullsFirst()),
    uniqueIndex("votes_one_open_per_item").on(t.spaceId, t.itemKey).where(sql`${t.status} = 'open'`),
    check("votes_status", sql`${t.status} IN ('open', 'passed', 'rejected', 'expired', 'cancelled')`),
    check("votes_decided", sql`(${t.status} = 'open') = (${t.decidedAt} IS NULL)`),
    check("votes_numbers", sql`${t.price} > 0 AND ${t.requiredYes} > 0`),
  ],
);

/**
 * Bảng `vote_ballots`: lá phiếu của một thành viên cho một bình chọn (khoá chính `(vote_id, user_id)`, mỗi người một phiếu). `approve` true là thuận. Ghi bởi api.
 */
export const voteBallots = pgTable(
  "vote_ballots",
  {
    voteId: uuid("vote_id")
      .notNull()
      .references(() => votes.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    approve: boolean("approve").notNull(),
    ...timestamps(),
  },
  (t) => [primaryKey({ columns: [t.voteId, t.userId] })],
);

/**
 * Bảng `space_items`: một SpaceItem, món đã đặt (hoặc cất kho) trên bản đồ của một xóm. Ghi bởi api; riêng cột `state` world cũng được ghi (`item:set_state`, spec/03 §5).
 * - `builtin`: có sẵn từ template (cần `template_object_key`, không có dòng sổ); đồ mua thì không
 * - `tx`, `ty`: toạ độ ô; cả hai null khi đồ ở kho xóm (`stored_at` có giá trị; đồ builtin không cất được)
 * - `zone_id`: zone chứa món (khoá ngoại ghép cùng `space_id`), null = ngoài mọi zone
 * - `level` 1-3; `state`: trạng thái động (radio, máy chiếu…)
 * - `ledger_entry_id`, `vote_id`: lần mua và bình chọn sinh ra nó
 */
export const spaceItems = pgTable(
  "space_items",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    itemKey: text("item_key")
      .notNull()
      .references(() => items.itemKey),
    // zone it stands in (shelf, projector…); null = outside any zone
    zoneId: uuid("zone_id"),
    // null while the item sits in the space storage (stored_at set)
    tx: integer("tx"),
    ty: integer("ty"),
    dir: dirEnum("dir").notNull().default("down"),
    builtin: boolean("builtin").notNull().default(false),
    // Tiled object name for builtin items, stable across template versions
    templateObjectKey: text("template_object_key"),
    level: smallint("level").notNull().default(1),
    storedAt: tstz("stored_at"),
    state: jsonb<Record<string, unknown>>("state").notNull().default(sql`'{}'::jsonb`),
    placedBy: uuid("placed_by").references(() => users.id, { onDelete: "set null" }),
    ledgerEntryId: uuid("ledger_entry_id").references(() => ledgerEntries.id, { onDelete: "set null" }),
    voteId: uuid("vote_id").references((): AnyPgColumn => votes.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    index("space_items_space_idx").on(t.spaceId),
    index("space_items_zone_idx").on(t.zoneId).where(sql`${t.zoneId} IS NOT NULL`),
    uniqueIndex("space_items_ledger_key").on(t.ledgerEntryId),
    uniqueIndex("space_items_template_object_key").on(t.spaceId, t.templateObjectKey),
    foreignKey({
      name: "space_items_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }),
    check("space_items_tile_nonneg", sql`${t.tx} >= 0 AND ${t.ty} >= 0`),
    check(
      "space_items_stored",
      sql`(${t.storedAt} IS NULL) = (${t.tx} IS NOT NULL AND ${t.ty} IS NOT NULL)
       AND (${t.storedAt} IS NULL OR (NOT ${t.builtin} AND ${t.zoneId} IS NULL))`,
    ),
    check("space_items_level", sql`${t.level} BETWEEN 1 AND 3`),
    check(
      "space_items_origin",
      sql`(${t.builtin} AND ${t.templateObjectKey} IS NOT NULL AND ${t.ledgerEntryId} IS NULL)
       OR (NOT ${t.builtin} AND ${t.templateObjectKey} IS NULL)`,
    ),
  ],
);

/**
 * Bảng `user_items`: món `wearable` mà một user sở hữu (UserItem). Món đang mặc nằm ở `users.look`. Ghi bởi api.
 * Mỗi `(user_id, item_key)` một dòng; `ledger_entry_id` là lần mua (duy nhất).
 */
export const userItems = pgTable(
  "user_items",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemKey: text("item_key")
      .notNull()
      .references(() => items.itemKey),
    ledgerEntryId: uuid("ledger_entry_id").references(() => ledgerEntries.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("user_items_user_item_key").on(t.userId, t.itemKey),
    uniqueIndex("user_items_ledger_key").on(t.ledgerEntryId),
  ],
);
