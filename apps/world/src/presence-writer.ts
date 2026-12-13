import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { Presence } from "@xom/protocol";
import type { Conn } from "#src/connection.ts";
import type { Logger } from "#src/logger.ts";

export const PRESENCE_REFRESH_INTERVAL_MS = 30_000;

export type PresenceWriter = ReturnType<typeof createPresenceWriter>;

export function createPresenceWriter(deps: { store: PresenceStore; log: Logger; now: () => number }) {
  const write = async (conn: Conn): Promise<void> => {
    if (conn.presenceConnectedAt === null) return;
    const avatar = conn.runtime?.sim.avatarOf(conn.userId);
    const activity = avatar?.presence.activity;
    const presence = {
      state: conn.presenceState,
      ...(activity ? { activity } : {}),
      ...(avatar?.zoneId ? { zoneId: avatar.zoneId } : {}),
      connectedAt: conn.presenceConnectedAt,
    } satisfies {
      state: Presence["state"];
      activity?: NonNullable<Presence["activity"]>;
      zoneId?: string;
      connectedAt: number;
    };
    try {
      await deps.store.set(conn.spaceId, conn.userId, presence);
    } catch (err) {
      deps.log.warn("presence write failed", { spaceId: conn.spaceId, userId: conn.userId, err });
    }
  };

  const connected = async (conn: Conn, at: number): Promise<void> => {
    conn.presenceState = "online";
    conn.presenceConnectedAt = at;
    await write(conn);
  };

  const set = async (conn: Conn, state: Exclude<Presence["state"], "offline">): Promise<void> => {
    conn.presenceState = state;
    if (conn.presenceConnectedAt === null) conn.presenceConnectedAt = deps.now();
    await write(conn);
  };

  const refresh = async (connections: Iterable<Conn>): Promise<void> => {
    await Promise.all(
      [...connections]
        .filter(
          (conn) =>
            conn.state === "joined" &&
            conn.presenceConnectedAt !== null &&
            conn.runtime?.conns.get(conn.userId) === conn,
        )
        .map(write),
    );
  };

  const remove = async (conn: Conn): Promise<void> => {
    try {
      await deps.store.delete(conn.spaceId, conn.userId);
    } catch (err) {
      deps.log.warn("presence delete failed", { spaceId: conn.spaceId, userId: conn.userId, err });
    }
  };

  return { connected, set, refresh, remove };
}

export function startPresenceRefresh(
  refresh: () => Promise<void>,
  setTimer: typeof setInterval = setInterval,
  clearTimer: typeof clearInterval = clearInterval,
): () => void {
  const timer = setTimer(() => void refresh(), PRESENCE_REFRESH_INTERVAL_MS);
  return () => clearTimer(timer);
}
