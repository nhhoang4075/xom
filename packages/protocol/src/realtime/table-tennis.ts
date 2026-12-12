import { z } from "zod";
import { EpochMs, Id, MapKey } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineMessage, perSecond } from "./define.ts";

export const TABLE_TENNIS_WIDTH = 1000;
export const TABLE_TENNIS_LENGTH = 1600;
export const TABLE_TENNIS_PADDLE_WIDTH = 240;
export const TABLE_TENNIS_WIN_SCORE = 7;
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
