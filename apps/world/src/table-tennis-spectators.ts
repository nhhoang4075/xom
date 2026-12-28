import type { ServerMessage } from "@xom/protocol";
import { TABLE_TENNIS_MAX_SPECTATORS, type TableTennisMatch } from "@xom/protocol/realtime";
import { type Conn, isDead } from "./connection.ts";

type Snapshot = Extract<ServerMessage, { type: "table_tennis:spectator_state" }>;
type Table = { snapshot: Snapshot; viewers: Set<Conn>; playerIds: string[] };

function paddle({ name, x, score, swingSeq }: NonNullable<TableTennisMatch["north"]>) {
  return { name, x, score, swingSeq };
}

export class TableTennisSpectators {
  private readonly tables = new Map<string, Table>();
  private readonly watching = new Map<Conn, string>();

  constructor(
    private readonly encode: (message: ServerMessage) => Uint8Array | null,
    private readonly sendBytes: (conn: Conn, bytes: Uint8Array) => void,
  ) {}

  liveTableKeys() {
    return [...this.tables.keys()].sort();
  }

  has(conn: Conn) {
    return this.watching.has(conn);
  }

  watch(conn: Conn, tableKey: string) {
    const table = this.tables.get(tableKey);
    if (!table) return "not_found";
    if (!table.viewers.has(conn) && table.viewers.size >= TABLE_TENNIS_MAX_SPECTATORS) return "conflict";
    const bytes = this.encode(table.snapshot);
    if (!bytes) return "internal";
    if (this.watching.get(conn) !== tableKey) this.stop(conn);
    table.viewers.add(conn);
    this.watching.set(conn, tableKey);
    this.sendBytes(conn, bytes);
    return null;
  }

  stop(conn: Conn, tableKey = this.watching.get(conn)) {
    if (!tableKey || this.watching.get(conn) !== tableKey) return;
    this.watching.delete(conn);
    this.tables.get(tableKey)?.viewers.delete(conn);
    if (isDead(conn)) return;
    const bytes = this.encode({ type: "table_tennis:watch_ended", tableKey });
    if (bytes) this.sendBytes(conn, bytes);
  }

  cheer(conn: Conn, tableKey: string, name: string, text: string): readonly string[] {
    const table = this.tables.get(tableKey);
    if (!table || this.watching.get(conn) !== tableKey) return [];
    const bytes = this.encode({ type: "table_tennis:cheered", tableKey, name, text });
    if (!bytes) return [];
    for (const viewer of table.viewers) {
      if (!isDead(viewer)) this.sendBytes(viewer, bytes);
    }
    return table.playerIds;
  }

  update(match: TableTennisMatch) {
    const { tableKey, phase, north, south } = match;
    const table = this.tables.get(tableKey);
    if (table && (phase === "ended" || match.matchId !== table.snapshot.match.matchId)) {
      for (const conn of table.viewers) this.stop(conn);
      this.tables.delete(tableKey);
    }
    if (!north || !south || phase === "waiting" || phase === "ended") return;
    if (
      phase === "result" &&
      table?.snapshot.match.phase === "result" &&
      table.snapshot.match.matchId === match.matchId
    )
      return;
    const snapshot: Snapshot = {
      type: "table_tennis:spectator_state",
      match: { ...match, phase, north: paddle(north), south: paddle(south) },
    };
    const viewers = this.tables.get(tableKey)?.viewers ?? new Set<Conn>();
    this.tables.set(tableKey, { snapshot, viewers, playerIds: [north.userId, south.userId] });
    if (!viewers.size) return;
    const bytes = this.encode(snapshot);
    if (!bytes) return;
    for (const conn of viewers) {
      if (!isDead(conn)) this.sendBytes(conn, bytes);
    }
  }
}
