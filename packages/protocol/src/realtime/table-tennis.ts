import { z } from "zod";
import { DisplayName, EpochMs, Id, MapKey } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineMessage, perSecond } from "./define.ts";

export const TABLE_TENNIS_WIDTH = 1000;
export const TABLE_TENNIS_LENGTH = 1600;
export const TABLE_TENNIS_PADDLE_WIDTH = 240;
export const TABLE_TENNIS_WIN_SCORE = 7;
export const TABLE_TENNIS_MAX_SPECTATORS = 8;
export const TABLE_TENNIS_CHEER_MAX = 40;
export const TABLE_TENNIS_SHOTS = ["normal", "smash", "spin"] as const;

export const TableTennisSeat = named("TableTennisSeat", z.enum(["north", "south"]));
export type TableTennisSeat = z.infer<typeof TableTennisSeat>;

const x = z.number().min(0).max(TABLE_TENNIS_WIDTH);
const y = z.number().min(0).max(TABLE_TENNIS_LENGTH);
const spin = z.number().min(-1).max(1);
const matchId = Id;
const action = { direction: "c2s", rate: perSecond(4) } as const;

export const TableTennisJoin = defineMessage(
  "table_tennis:join",
  { tableKey: MapKey },
  {
    ...action,
    summary: "Take the available table tennis seat in the avatar's interaction area.",
  },
);
export const TableTennisAim = defineMessage(
  "table_tennis:aim",
  { matchId, x },
  {
    direction: "c2s",
    rate: perSecond(24),
    summary: "Set the target lateral position of the player's paddle.",
  },
);
export const TableTennisSwing = defineMessage(
  "table_tennis:swing",
  { matchId, spin: spin.default(0) },
  {
    direction: "c2s",
    rate: perSecond(8),
    summary: "Swing the player's paddle: serve, or open a short window for a smash or a spin shot.",
  },
);
export const TableTennisLeave = defineMessage(
  "table_tennis:leave",
  { matchId },
  {
    ...action,
    summary: "Release the player's seat and end the table tennis match.",
  },
);
export const TableTennisRematch = defineMessage(
  "table_tennis:rematch",
  { matchId },
  {
    ...action,
    summary: "Request a fresh match with the same two players.",
  },
);

export const TableTennisWatch = defineMessage(
  "table_tennis:watch",
  { tableKey: MapKey },
  { ...action, summary: "Watch an ongoing table tennis match in the joined space without taking a seat." },
);

export const TableTennisUnwatch = defineMessage(
  "table_tennis:unwatch",
  { tableKey: MapKey },
  { ...action, summary: "Stop watching this table without leaving a player seat." },
);

export const TableTennisCheer = defineMessage(
  "table_tennis:cheer",
  { tableKey: MapKey, text: z.string().trim().min(1).max(TABLE_TENNIS_CHEER_MAX) },
  {
    direction: "c2s",
    rate: perSecond(3),
    summary: "Shout a short cheer for the match being watched. Never stored.",
  },
);

const Player = z.object({
  userId: Id,
  name: z.string().min(1).max(50),
  x,
  score: z.int().min(0).max(TABLE_TENNIS_WIN_SCORE),
  ready: z.boolean(),
  swingSeq: z.int().nonnegative(),
});

export const TableTennisMatch = named(
  "TableTennisMatch",
  z.object({
    matchId,
    tableKey: MapKey,
    phase: z.enum(["waiting", "serve", "playing", "paused", "result", "ended"]),
    north: Player.nullable(),
    south: Player.nullable(),
    ball: z.object({ x, y, z: z.number().min(0), spin }),
    rally: z.int().nonnegative(),
    lastShot: z.enum(TABLE_TENNIS_SHOTS).nullable(),
    lastBounce: z.object({ x, y, seq: z.int().nonnegative() }).nullable(),
    serving: TableTennisSeat,
    winner: TableTennisSeat.nullable(),
    departed: TableTennisSeat.nullable(),
    deadline: EpochMs.nullable(),
  }),
);
export type TableTennisMatch = z.infer<typeof TableTennisMatch>;

export const TableTennisState = defineMessage(
  "table_tennis:state",
  {
    match: TableTennisMatch.nullable(),
  },
  {
    direction: "s2c",
    summary: "Authoritative state of the recipient's table tennis match, or null once they leave.",
    audience: "the seated players",
  },
);

const visiblePaddle = Player.pick({ x: true, score: true, swingSeq: true }).extend({ name: DisplayName });

export const TableTennisSpectatorState = defineMessage(
  "table_tennis:spectator_state",
  {
    match: TableTennisMatch.extend({
      phase: z.enum(["serve", "playing", "paused", "result"]),
      north: visiblePaddle,
      south: visiblePaddle,
    }),
  },
  {
    direction: "s2c",
    summary: "A full read-only snapshot on admission and each subsequent table tennis update.",
    audience: "authorized spectators of this table in the joined space",
  },
);

export const TableTennisWatchEnded = defineMessage(
  "table_tennis:watch_ended",
  { tableKey: MapKey },
  {
    direction: "s2c",
    summary: "Clear the spectator view when the subscription to this table ends.",
    audience: "the connection that stopped watching",
  },
);

export const TableTennisTablesChanged = defineMessage(
  "table_tennis:tables_changed",
  { tableKeys: z.array(MapKey).max(32) },
  {
    direction: "s2c",
    summary: "The tables of this space that have a match in progress, so the UI can offer to watch it.",
    audience: "joined space on join and when the set changes",
  },
);

export const TableTennisCheered = defineMessage(
  "table_tennis:cheered",
  { tableKey: MapKey, name: DisplayName, text: z.string().min(1).max(TABLE_TENNIS_CHEER_MAX) },
  {
    direction: "s2c",
    summary: "A spectator's cheer, shown over the court and then forgotten.",
    audience: "the players and spectators of this table",
  },
);
