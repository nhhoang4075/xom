import { COFFEE_RADIO, radioState } from "@xom/core/sim";
import { schema } from "@xom/db";
import { ItemState, type SpaceItem } from "@xom/protocol";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { spaceItems } = schema;

const placedCoffeeRadio = (spaceId: string) =>
  and(
    eq(spaceItems.spaceId, spaceId),
    eq(spaceItems.templateObjectKey, COFFEE_RADIO.templateObjectKey),
    eq(spaceItems.itemKey, COFFEE_RADIO.itemKey),
    eq(spaceItems.builtin, true),
    isNotNull(spaceItems.zoneId),
    isNull(spaceItems.storedAt),
  );

function asRadio(row: typeof spaceItems.$inferSelect): SpaceItem {
  const parsed = ItemState.safeParse(row.state);
  return {
    spaceItemId: row.id,
    function: "radio",
    itemKey: row.itemKey,
    tx: row.tx,
    ty: row.ty,
    dir: row.dir,
    zoneId: row.zoneId,
    stored: false,
    level: row.level,
    builtin: true,
    placedBy: row.placedBy,
    state: parsed.success && parsed.data.function === "radio" ? parsed.data : radioState(false, 0),
  };
}

export async function loadCoffeeRadio({ db }: Pick<Deps, "db">, spaceId: string) {
  const [row] = await db.select().from(spaceItems).where(placedCoffeeRadio(spaceId));
  return row ? asRadio(row) : undefined;
}

export async function setCoffeeRadio(
  { db }: Pick<Deps, "db">,
  spaceId: string,
  spaceItemId: string,
  playing: boolean,
  now: () => number,
) {
  return db.transaction(async (tx) => {
    const match = and(placedCoffeeRadio(spaceId), eq(spaceItems.id, spaceItemId));
    const [row] = await tx.select().from(spaceItems).where(match).for("update");
    if (!row) return;
    const parsed = ItemState.safeParse(row.state);
    const previous = parsed.success && parsed.data.function === "radio" ? parsed.data : undefined;
    const t = now();
    const state = radioState(playing, t, previous);
    await tx.update(spaceItems).set({ state }).where(match);
    return { state, t };
  });
}
