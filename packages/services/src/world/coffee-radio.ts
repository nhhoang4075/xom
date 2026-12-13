import { reanchorRadioPlaylist, type TimedRadioTrack } from "@xom/core/rules/radio-playlist";
import { COFFEE_RADIO_OBJECT_KEY, radioState } from "@xom/core/sim";
import { schema } from "@xom/db";
import { ItemState, type SpaceItem } from "@xom/protocol";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { readRadioPlaylist } from "#src/radio/radio-tracks.ts";
import type { Deps } from "#src/shared/deps.ts";

const { spaceItems } = schema;
const Timeline = z
  .array(z.object({ key: z.string(), durationMs: z.int().positive() }))
  .min(1)
  .max(21);

function storedTimeline(state: Record<string, unknown>): TimedRadioTrack[] {
  const parsed = Timeline.safeParse(state.playlistTimeline);
  return parsed.success ? parsed.data : [{ key: "chill-lofi", durationMs: 137_484 }];
}

const placedCoffeeRadio = (spaceId: string) =>
  and(
    eq(spaceItems.spaceId, spaceId),
    eq(spaceItems.templateObjectKey, COFFEE_RADIO_OBJECT_KEY),
    eq(spaceItems.itemKey, "radio"),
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
    await tx
      .update(spaceItems)
      .set({ state: { ...state, playlistTimeline: storedTimeline(row.state) } })
      .where(match);
    return { state, t };
  });
}

export async function refreshCoffeeRadioPlaylist(
  { db }: Pick<Deps, "db">,
  spaceId: string,
  now: () => number,
) {
  return db.transaction(async (tx) => {
    const match = placedCoffeeRadio(spaceId);
    const [row] = await tx.select().from(spaceItems).where(match).for("update");
    if (!row) return;
    const radio = asRadio(row);
    if (radio.state?.function !== "radio") return;
    const current = await readRadioPlaylist(tx, spaceId);
    if (radio.state.playlistRevision === current.playlistRevision) return { radio };
    const next = current.items.map((item) => ({ key: item.trackId, durationMs: item.durationMs }));
    const state = {
      ...radio.state,
      playlistRevision: current.playlistRevision,
      startedAt: reanchorRadioPlaylist(storedTimeline(row.state), next, radio.state.startedAt, now()),
    };
    await tx
      .update(spaceItems)
      .set({ state: { ...state, playlistTimeline: next } })
      .where(match);
    return { radio: { ...radio, state } };
  });
}
