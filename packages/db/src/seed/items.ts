/**
 * Upsert the code catalog into `items`. Code is the source of truth:
 *   - every catalog entry is inserted or updated (by item_key);
 *   - an entry with `retired: true`, or a row whose key vanished from code, gets retired_at (never deleted).
 * Run: `bun run --filter @xom/db seed` (DATABASE_URL), at every deploy after migrations.
 */
import type { FurnitureItem } from "@xom/core/catalog/items";
import { and, isNull, notInArray, sql } from "drizzle-orm";
import { createDb, type DbOrTx } from "#src/client.ts";
import { items } from "#src/schema/index.ts";

type ItemRow = typeof items.$inferInsert;

/**
 * Hình dạng tối thiểu của một món `wearable` mà seed cần (khớp `packages/core/src/catalog/wearables.ts`); các trường khác đi vào cột `data`.
 */
export type WearableLike = {
  itemKey: string;
  kind: "wearable";
  name: string;
  price: number | null;
  layer: ItemRow["layer"];
  retired?: boolean;
  [k: string]: unknown;
};

/**
 * Đổi một món `furniture` của catalog code thành dòng `items`. Số cấp tối đa = 1 + số giá nâng cấp; các trường dư (sprite, thẻ…) vào `data`; `retired` thì đặt `retired_at`.
 */
export function furnitureToRow(f: FurnitureItem): ItemRow {
  const {
    itemKey,
    kind,
    name,
    price,
    function: fn,
    footprint,
    minSpaceLevel,
    utility,
    scenery,
    upgradePrices,
    retired,
    ...rest
  } = f;
  return {
    itemKey,
    kind,
    name,
    price,
    function: fn,
    layer: null,
    footprintW: footprint.w,
    footprintH: footprint.h,
    utility,
    scenery,
    minSpaceLevel,
    maxLevel: 1 + (upgradePrices?.length ?? 0),
    data: { ...rest, ...(upgradePrices ? { upgradePrices } : {}) },
    retiredAt: retired ? new Date() : null,
  };
}

/** Đổi một món `wearable` của catalog code thành dòng `items`. Thiếu `layer` thì ném lỗi. */
export function wearableToRow(w: WearableLike): ItemRow {
  const { itemKey, kind, name, price, layer, retired, ...rest } = w;
  if (!layer) throw new Error(`wearable ${itemKey} has no layer`);
  return {
    itemKey,
    kind,
    name,
    price,
    layer,
    function: null,
    data: rest,
    retiredAt: retired ? new Date() : null,
  };
}

/**
 * Upsert catalog vào bảng `items` theo `item_key`; món bị `retired` hoặc khoá biến mất khỏi code thì được đặt `retired_at` (không bao giờ xoá dòng, giữ nguyên thời điểm ngừng bán đầu tiên). Trùng `itemKey` trong catalog thì ném lỗi. Trả số dòng upsert và số dòng retired thêm.
 */
export async function seedItems(db: DbOrTx, rows: ItemRow[]): Promise<{ upserted: number; retired: number }> {
  if (rows.length === 0) return { upserted: 0, retired: 0 };
  const keys = rows.map((r) => r.itemKey);
  if (new Set(keys).size !== keys.length) throw new Error("duplicate itemKey in catalog");
  await db
    .insert(items)
    .values(rows)
    .onConflictDoUpdate({
      target: items.itemKey,
      set: {
        kind: sql`excluded.kind`,
        function: sql`excluded.function`,
        layer: sql`excluded.layer`,
        name: sql`excluded.name`,
        price: sql`excluded.price`,
        footprintW: sql`excluded.footprint_w`,
        footprintH: sql`excluded.footprint_h`,
        utility: sql`excluded.utility`,
        scenery: sql`excluded.scenery`,
        minSpaceLevel: sql`excluded.min_space_level`,
        maxLevel: sql`excluded.max_level`,
        data: sql`excluded.data`,
        // keep the first retirement time
        retiredAt: sql`CASE WHEN excluded.retired_at IS NULL THEN NULL ELSE COALESCE(${items.retiredAt}, excluded.retired_at) END`,
        updatedAt: sql`now()`,
      },
    });
  const gone = await db
    .update(items)
    .set({ retiredAt: new Date() })
    .where(and(notInArray(items.itemKey, keys), isNull(items.retiredAt)))
    .returning({ itemKey: items.itemKey });
  return { upserted: rows.length, retired: gone.length };
}

/**
 * Nạp cả hai catalog code (đồ nội thất và đồ mặc) thành các dòng `items`. Nếu `wearables.ts` chưa có thì chỉ seed nội thất và cảnh báo.
 */
export async function loadCatalogRows(): Promise<ItemRow[]> {
  const { FURNITURE_ITEMS } = await import("@xom/core/catalog/items");
  let wearables: WearableLike[] = [];
  try {
    const spec = "@xom/core/catalog/wearables"; // variable: file may not exist yet
    const mod = (await import(spec)) as Record<string, unknown>;
    const list = Object.values(mod).find((v) => Array.isArray(v) && v.every((x) => x?.kind === "wearable"));
    wearables = (list as WearableLike[] | undefined) ?? [];
  } catch {
    console.warn("catalog/wearables not found: seeding furniture only");
  }
  return [...FURNITURE_ITEMS.map(furnitureToRow), ...wearables.map(wearableToRow)];
}

if (import.meta.main) {
  const { db, close } = createDb(undefined, { max: 1 });
  const res = await seedItems(db, await loadCatalogRows());
  console.log("items seeded", res);
  await close();
}
