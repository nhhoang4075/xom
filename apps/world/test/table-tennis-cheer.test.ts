import { expect, test } from "bun:test";
import type { TableTennisMatch } from "@xom/protocol/realtime";
import type { Conn } from "#src/connection.ts";
import { TableTennisSpectators } from "#src/table-tennis-spectators.ts";

const player = (userId: string, name: string) => ({
  userId,
  name,
  x: 500,
  score: 0,
  ready: false,
  swingSeq: 0,
});

const AN = "01a250b9-29a1-7614-b563-86c6d84afca3";
const BINH = "01a250b9-29a1-7614-b563-86c6d84afca4";

const match = {
  matchId: "01a250b9-29a1-7614-b563-86c6d84afca2",
  tableKey: "table",
  phase: "playing",
  north: player(AN, "An"),
  south: player(BINH, "Binh"),
  ball: { x: 500, y: 800, z: 0, spin: 0 },
  rally: 0,
  lastShot: null,
  lastBounce: null,
  serving: "north",
  winner: null,
  departed: null,
  deadline: null,
} as TableTennisMatch;

test("a spectator's cheer reaches the viewers and names the players to notify", () => {
  const sent: [Conn, string][] = [];
  const spectators = new TableTennisSpectators(
    (message) => new TextEncoder().encode(message.type),
    (conn, bytes) => {
      sent.push([conn, new TextDecoder().decode(bytes)]);
    },
  );
  const viewer = { closing: false, state: "joined" } as Conn;
  const stranger = { closing: false, state: "joined" } as Conn;
  spectators.update(match);
  spectators.watch(viewer, "table");
  sent.length = 0;

  expect(spectators.cheer(stranger, "table", "Cuong", "Go")).toEqual([]);
  expect(sent).toEqual([]);
  expect(spectators.cheer(viewer, "table", "Cuong", "Go")).toEqual([AN, BINH]);
  expect(sent).toEqual([[viewer, "table_tennis:cheered"]]);
});
