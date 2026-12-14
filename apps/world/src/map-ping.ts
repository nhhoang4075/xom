import { TILE_PX } from "@xom/core/sim";
import type { ClientMessage, ServerMessage } from "@xom/protocol";
import type { Conn } from "./connection.ts";
import type { SpaceRuntime } from "./space-registry.ts";

const COOLDOWN_MS = 1_000;
const DISPLAY_MS = 3_000;

type Request = Extract<ClientMessage, { type: "map_ping:send" }>;
type Shown = Extract<ServerMessage, { type: "map_ping:shown" }>;
type RejectCode = "not_joined" | "not_in_zone" | "validation_failed" | "rate_limited";

export function createMapPingHandler(
  sendTo: (conn: Conn, message: Shown) => void,
  reject: (conn: Conn, refType: Request["type"], code: RejectCode, extra?: { retryAfterMs?: number }) => void,
) {
  const nextAllowedAt = new Map<string, number>();

  const sweep = (now: number) => {
    for (const [userId, until] of nextAllowedAt) {
      if (now >= until) nextAllowedAt.delete(userId);
    }
  };

  const handle = (conn: Conn, runtime: SpaceRuntime, msg: Request, now: number) => {
    const { sim, conns } = runtime;
    if (
      conn.state !== "joined" ||
      conn.closing ||
      conn.runtime !== runtime ||
      conns.get(conn.userId) !== conn
    )
      return reject(conn, msg.type, "not_joined");

    const avatar = sim.avatarOf(conn.userId);
    if (!avatar) return reject(conn, msg.type, "not_joined");
    const { x, y } = msg;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      y < 0 ||
      x >= sim.map.widthPx ||
      y >= sim.map.heightPx
    )
      return reject(conn, msg.type, "validation_failed");

    const zoneId = avatar.zoneId;
    if (sim.map.zoneIdAt(Math.floor(x / TILE_PX), Math.floor(y / TILE_PX)) !== zoneId)
      return reject(conn, msg.type, "not_in_zone");

    const until = nextAllowedAt.get(conn.userId);
    if (until !== undefined && now < until)
      return reject(conn, msg.type, "rate_limited", { retryAfterMs: until - now });
    nextAllowedAt.set(conn.userId, now + COOLDOWN_MS);

    const shown: Shown = { type: "map_ping:shown", x, y, zoneId, t: now, expiresAt: now + DISPLAY_MS };
    for (const userId of zoneId === null ? sim.lobbyOccupants() : sim.occupantsOf(zoneId)) {
      const recipient = conns.get(userId);
      if (
        recipient?.state === "joined" &&
        !recipient.closing &&
        recipient.runtime === runtime &&
        sim.avatarOf(userId)?.zoneId === zoneId
      )
        sendTo(recipient, shown);
    }
  };

  return { handle, sweep };
}
