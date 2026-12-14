import {
  anchorRadio,
  controlRadio,
  reanchorRadioPlaylist,
  type TimedRadioTrack,
} from "@xom/core/rules/radio-playlist";
import { COFFEE_RADIO_OBJECT_KEY, radioState } from "@xom/core/sim";
import { schema } from "@xom/db";
import { ItemState, type RadioControl, type SpaceItem } from "@xom/protocol";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_TRACK, readRadioPlaylist } from "#src/radio/radio-tracks.ts";
import type { Deps } from "#src/shared/deps.ts";

const { spaceItems } = schema;
const Timeline = z
  .array(z.object({ key: z.string(), durationMs: z.int().positive() }))
  .min(1)
  .max(21);

function storedTimeline(state: Record<string, unknown>): TimedRadioTrack[] {
  const parsed = Timeline.safeParse(state.playlistTimeline);
  return parsed.success
    ? parsed.data
    : [{ key: DEFAULT_TRACK.trackId, durationMs: DEFAULT_TRACK.durationMs }];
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
  intent?: { actorId: string; control?: RadioControl; revision?: string; startedAt?: number | null },
) {
  return db.transaction(async (tx) => {
    const match = and(placedCoffeeRadio(spaceId), eq(spaceItems.id, spaceItemId));
    const [row] = await tx.select().from(spaceItems).where(match).for("update");
    if (!row) return;
    const parsed = ItemState.safeParse(row.state);
    const previous = parsed.success && parsed.data.function === "radio" ? parsed.data : undefined;
    if (intent) {
      const { spaceMembers } = schema;
      const [member] = await tx
        .select({ role: spaceMembers.role })
        .from(spaceMembers)
        .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, intent.actorId)))
        .for("share");
      if (
        !member ||
        member.role === "guest" ||
        (intent.control?.action === "seek" && member.role !== "owner" && member.role !== "admin")
      )
        return;
    }
    const t = now();
    const timeline = storedTimeline(row.state);
    const live =
      previous?.endsAt !== undefined && previous.endsAt <= t ? radioState(false, t, previous) : previous;
    let state: ReturnType<typeof radioState> | undefined;
    if (intent?.control) {
      if (!live || live.playlistRevision !== intent.revision || live.startedAt !== intent.startedAt) return;
      state = controlRadio(live, timeline, t, intent.control);
      if (!state) return;
    } else if (playing && live?.playing) {
      state = live;
    } else {
      state = anchorRadio(radioState(playing, t, live), timeline, t, playing ? t : null);
    }
    await tx
      .update(spaceItems)
      .set({ state: { ...state, playlistTimeline: timeline } })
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
    const t = now();
    const expired = radio.state.endsAt !== undefined && radio.state.endsAt <= t;
    const current = await readRadioPlaylist(tx, spaceId);
    if (!expired && radio.state.playlistRevision === current.playlistRevision) return { radio };
    const next = current.items.map((item) => ({ key: item.trackId, durationMs: item.durationMs }));
    const startedAt = expired
      ? null
      : reanchorRadioPlaylist(
          storedTimeline(row.state),
          next,
          radio.state.startedAt,
          t,
          radio.state.repeatIndex,
        );
    const state = anchorRadio(
      { ...radio.state, playlistRevision: current.playlistRevision },
      next,
      t,
      startedAt,
    );
    await tx
      .update(spaceItems)
      .set({ state: { ...state, playlistTimeline: next } })
      .where(match);
    return { radio: { ...radio, state } };
  });
}
