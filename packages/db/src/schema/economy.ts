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
 * Catalog. A copy of packages/core/src/catalog/{items,wearables}.ts, upserted by src/seed/items.ts.
 * Code is the source of truth; rows are never deleted (retired_at instead) so old space_items stay valid.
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

/** A wallet belongs to exactly one user or one space, per currency. Balance can never go negative. */
export const wallets = pgTable(
  "wallets",
  {
    id: id(),
    ownerKind: walletOwnerEnum("owner_kind").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    currency: currencyEnum("currency").notNull(),
    balance: bigint("balance", { mode: "number" }).notNull().default(0),
    // sum of all positive deltas; for a space xu wallet this drives SpaceLevel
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

/** Append-only (UPDATE blocked by trigger, migration 0001). Correct mistakes with a reversing entry. */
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

/** Approval of a big purchase from the fund (> threshold). */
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

/** A catalog item placed on a space's map. Builtin = came with the template (cabinet, calendar…). */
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

/** Wearables a user owns. Which ones are worn lives in users.look. */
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
