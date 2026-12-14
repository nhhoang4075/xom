import { RADIO_DISC_MAX_PREVIEW_MS, RADIO_DISC_MAX_PRICE } from "@xom/protocol/rest";
import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_common.ts";
import { ledgerEntries } from "./economy.ts";
import { spaces } from "./space.ts";

export const radioDiscs = pgTable(
  "radio_discs",
  {
    id: id(),
    title: text("title").notNull(),
    artist: text("artist").notNull(),
    price: integer("price").notNull(),
    durationMs: integer("duration_ms"),
    previewDurationMs: integer("preview_duration_ms").notNull(),
    rightsReference: text("rights_reference").notNull(),
    onSale: boolean("on_sale").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    check("radio_discs_duration", sql`${t.durationMs} IS NULL OR ${t.durationMs} BETWEEN 10000 AND 900000`),
    check("radio_discs_price", sql`${t.price} BETWEEN 1 AND ${sql.raw(String(RADIO_DISC_MAX_PRICE))}`),
    check(
      "radio_discs_preview_duration",
      sql`${t.previewDurationMs} BETWEEN 1 AND ${sql.raw(String(RADIO_DISC_MAX_PREVIEW_MS))}`,
    ),
    check("radio_discs_rights_reference", sql`length(btrim(${t.rightsReference})) > 0`),
  ],
);

export const radioDiscUnlocks = pgTable(
  "radio_disc_unlocks",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    discId: uuid("disc_id")
      .notNull()
      .references(() => radioDiscs.id),
    ledgerEntryId: uuid("ledger_entry_id")
      .notNull()
      .references(() => ledgerEntries.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("radio_disc_unlocks_space_disc_key").on(t.spaceId, t.discId),
    unique("radio_disc_unlocks_ledger_entry_key").on(t.ledgerEntryId),
  ],
);
