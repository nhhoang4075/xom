import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import { type Item, ItemState, type Purchase, type SpaceItem } from "@xom/protocol";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { items, ledgerEntries, spaceItems, users, wallets } = schema;

type ItemRow = typeof items.$inferSelect;

function parsePriority(raw: unknown): "P0" | "P1" | "P2" {
  return raw === "P0" || raw === "P1" || raw === "P2" ? raw : "P0";
}

function parseUpgradePrices(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0);
}

function toItemDto(row: ItemRow): Item {
  const data = row.data ?? {};
  return {
    itemKey: row.itemKey,
    kind: row.kind,
    function: row.function,
    name: row.name,
    description: typeof data.description === "string" ? data.description : "",
    price: row.price ?? 0,
    upgradePrices: parseUpgradePrices(data.upgradePrices),
    minSpaceLevel: row.minSpaceLevel,
    footprint: { tw: row.footprintW ?? 1, th: row.footprintH ?? 1 },
    stars: { utility: row.utility, scenery: row.scenery },
    priority: parsePriority(data.priority),
  };
}

export async function listItems(
  deps: Pick<Deps, "db">,
  opts: { kind?: "furniture" | "wearable" | undefined } = {},
): Promise<{ items: Item[] }> {
  const rows = await deps.db
    .select()
    .from(items)
    .where(
      and(isNull(items.retiredAt), isNotNull(items.price), opts.kind ? eq(items.kind, opts.kind) : undefined),
    )
    .orderBy(asc(items.minSpaceLevel), asc(items.price), asc(items.itemKey));
  return { items: rows.map(toItemDto) };
}

export async function getItem(deps: Pick<Deps, "db">, itemKey: string): Promise<Item> {
  const [row] = await deps.db.select().from(items).where(eq(items.itemKey, itemKey));
  if (!row) throw new AppError("not_found", "Không tìm thấy món đồ này.");
  return toItemDto(row);
}

export async function listSpaceItems(
  deps: Pick<Deps, "db">,
  userId: string,
  spaceId: string,
  opts: { stored?: boolean | undefined } = {},
): Promise<{ items: SpaceItem[] }> {
  await requireMember(deps, spaceId, userId);
  const rows = await deps.db
    .select({
      spaceItem: spaceItems,
      fn: items.function,
    })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .where(
      and(
        eq(spaceItems.spaceId, spaceId),
        opts.stored === true
          ? isNotNull(spaceItems.storedAt)
          : opts.stored === false
            ? isNull(spaceItems.storedAt)
            : undefined,
      ),
    )
    .orderBy(asc(spaceItems.createdAt), asc(spaceItems.id));

  return { items: rows.map(({ spaceItem, fn }) => toSpaceItemDto(spaceItem, fn)) };
}

export function toSpaceItemDto(
  spaceItem: typeof spaceItems.$inferSelect,
  fn: ItemRow["function"],
): SpaceItem {
  const parsedState = ItemState.safeParse(spaceItem.state);
  return {
    spaceItemId: spaceItem.id,
    itemKey: spaceItem.itemKey,
    function: fn,
    tx: spaceItem.tx,
    ty: spaceItem.ty,
    dir: spaceItem.dir,
    zoneId: spaceItem.zoneId,
    stored: spaceItem.storedAt !== null,
    level: spaceItem.level,
    builtin: spaceItem.builtin,
    placedBy: spaceItem.placedBy,
    state: parsedState.success ? parsedState.data : null,
  };
}

export async function listSpacePurchases(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  userId: string,
  spaceId: string,
  opts: { cursor?: string | undefined; limit: number },
): Promise<{ items: Purchase[]; nextCursor: string | null }> {
  const member = await requireMember(deps, spaceId, userId);
  if (!can(member.role, "space.view_ledger")) {
    throw new AppError("forbidden", "Khách không xem được lịch sử mua của xóm.");
  }
  let after: { at: string; id: string } | null = null;
  if (opts.cursor) {
    const c = await decodeCursor(deps.config.cursorSecret, "space_purchases", opts.cursor);
    after = { at: c.sortKey, id: c.id };
  }

  const rows = await deps.db
    .select({
      entry: ledgerEntries,
      spaceItem: spaceItems,
      buyer: users,
      createdAtRaw: sql<string>`${ledgerEntries.createdAt}::text`,
    })
    .from(ledgerEntries)
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .innerJoin(spaceItems, eq(spaceItems.ledgerEntryId, ledgerEntries.id))
    .innerJoin(users, eq(users.id, ledgerEntries.actorId))
    .where(
      and(
        eq(wallets.spaceId, spaceId),
        eq(wallets.currency, "coin"),
        eq(ledgerEntries.reason, "purchase"),
        after
          ? sql`(${ledgerEntries.createdAt}, ${ledgerEntries.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
    .limit(opts.limit + 1);

  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > opts.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "space_purchases", {
          sortKey: last.createdAtRaw,
          id: last.entry.id,
        })
      : null;

  return {
    items: pageRows.map(({ entry, spaceItem, buyer }) => ({
      purchaseId: entry.id,
      itemKey: spaceItem.itemKey,
      walletOwner: "space",
      price: Math.abs(entry.delta),
      buyer: toUserSummary(buyer),
      spaceItemId: spaceItem.id,
      userItemId: null,
      createdAt: entry.createdAt.toISOString(),
    })),
    nextCursor,
  };
}
