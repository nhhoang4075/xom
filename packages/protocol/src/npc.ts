import { z } from "zod";

import { MEETUP_KINDS, MEETUP_VISIBILITIES, RSVP_ANSWERS } from "./enums.ts";
import { IsoDateTime } from "./primitives.ts";

export const NpcKey = z.enum(["may", "an", "muc"]);
export type NpcKey = z.infer<typeof NpcKey>;
export const NPC_PROFILES = [
  {
    key: "may",
    displayName: "Mây",
    look: {
      body: { itemKey: "body_02" },
      hair: { itemKey: "hair_11", variant: "02" },
      outfit: { itemKey: "outfit_11", variant: "04" },
    },
  },
  {
    key: "an",
    displayName: "An",
    look: {
      body: { itemKey: "body_03" },
      hair: { itemKey: "hair_07", variant: "04" },
      outfit: { itemKey: "outfit_05", variant: "01" },
    },
  },
  {
    key: "muc",
    displayName: "Mực",
    look: {
      body: { itemKey: "body_01" },
      hair: { itemKey: "hair_18", variant: "04" },
      outfit: { itemKey: "outfit_20", variant: "01" },
    },
  },
] as const;
export const NpcEventField = z.enum([
  "title",
  "description",
  "kind",
  "visibility",
  "zoneId",
  "reserveZone",
  "startsAt",
  "endsAt",
]);
export type NpcEventField = z.infer<typeof NpcEventField>;
export const NpcProposal = z.object({
  action: z.enum(["create", "update", "cancel", "rsvp"]),
  meetupId: z.uuid().optional(),
  answer: z.enum(RSVP_ANSWERS).optional(),
  changedFields: z.array(NpcEventField).optional(),
  event: z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().max(5000),
    kind: z.enum(MEETUP_KINDS),
    visibility: z.enum(MEETUP_VISIBILITIES),
    zoneId: z.uuid().nullable(),
    reserveZone: z.boolean(),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime,
  }),
});
export type NpcProposal = z.infer<typeof NpcProposal>;
export const NpcQuiz = z.object({
  quizId: z.uuid(),
  index: z.int().nonnegative(),
  total: z.int().positive(),
  score: z.int().nonnegative(),
  question: z.string(),
  choices: z.array(z.string()),
  explanation: z.string().optional(),
  finished: z.boolean(),
});
export type NpcQuiz = z.infer<typeof NpcQuiz>;
export const NpcRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("radio_confirm"), proposalId: z.uuid() }),
  z.object({
    action: z.literal("quiz_answer"),
    quizId: z.uuid(),
    index: z.int().min(0).max(4),
    choice: z.int().min(0).max(3),
  }),
  z.object({ action: z.literal("quiz_end"), quizId: z.uuid() }),
  z.object({ action: z.enum(["talk", "invite", "cancel", "stop_following"]) }),
  z.object({ action: z.literal("chat"), text: z.string().trim().min(1).max(400) }),
]);
export const NpcEventData = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("table_tennis_result"),
    playerScore: z.int().nonnegative(),
    npcScore: z.int().nonnegative(),
  }),
  z.strictObject({ kind: z.literal("npc_say"), text: z.string().min(1).max(200) }),
]);
export type NpcEventData = z.infer<typeof NpcEventData>;
export const NpcLine = z.object({
  id: z.uuid(),
  role: z.enum(["user", "assistant", "event"]),
  content: z.string(),
  omitFromModel: z.boolean().optional(),
});
export type NpcLine = z.infer<typeof NpcLine>;
export const NpcReply = z.object({
  tableTennis: z.boolean().optional(),
  userId: z.uuid(),
  status: z.enum(["idle", "talking", "walking", "waiting", "playing", "busy"]),
  text: z.string().optional(),
  place: z.object({ x: z.number(), y: z.number(), name: z.string() }).optional(),
  radio: z
    .object({
      spaceItemId: z.uuid(),
      proposalId: z.uuid(),
      action: z.enum(["play", "next", "stop"]),
      trackId: z.string().optional(),
      title: z.string(),
    })
    .optional(),
  proposal: NpcProposal.optional(),
  quiz: NpcQuiz.optional(),
  sources: z
    .array(z.object({ title: z.string(), url: z.string() }))
    .max(5)
    .optional(),
  history: z.array(NpcLine).optional(),
  resetAt: z.number().optional(),
  remaining: z.number().optional(),
});
export type NpcRequest = z.infer<typeof NpcRequest>;
export type NpcReply = z.infer<typeof NpcReply>;

export const TableTennisMemory = z.strictObject({
  lastMatchId: z.uuid(),
  playerScore: z.int().nonnegative(),
  npcScore: z.int().nonnegative(),
  wins: z.int().nonnegative(),
  losses: z.int().nonnegative(),
});
export type TableTennisMemory = z.infer<typeof TableTennisMemory>;
export const GameStats = z.object({
  table_tennis: TableTennisMemory.optional(),
  quiz: z
    .object({
      gamesPlayed: z.int().nonnegative(),
      bestScore: z.int().nonnegative(),
      totalCorrect: z.int().nonnegative(),
    })
    .optional(),
});
export type GameStats = z.infer<typeof GameStats>;
export const NpcPreferences = z.object({
  address: z.string().trim().min(1).max(48).optional(),
  durationMinutes: z.int().min(1).max(1440).optional(),
  preferredRoom: z.uuid().optional(),
  reserveRoom: z.boolean().optional(),
  preferredTime: z
    .object({ from: z.iso.time({ precision: -1 }), to: z.iso.time({ precision: -1 }) })
    .optional(),
});
export type NpcPreferences = z.infer<typeof NpcPreferences>;
export const NpcQuestions = z
  .array(
    z.strictObject({
      question: z.string().trim().min(1).max(360),
      choices: z
        .array(z.string().trim().min(1).max(160))
        .length(4)
        .refine((xs) => new Set(xs).size === 4),
      correct: z.int().min(0).max(3),
      explanation: z.string().max(400),
    }),
  )
  .length(5);
export type NpcQuestions = z.infer<typeof NpcQuestions>;
export const NpcMemory = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.enum(["personal_preferences", "event_preferences"]),
    version: z.literal(1),
    data: NpcPreferences,
  }),
  z.strictObject({ kind: z.literal("game_stats"), version: z.literal(1), data: GameStats }),
  z.strictObject({ kind: z.literal("table_tennis"), version: z.literal(1), data: TableTennisMemory }),
]);
export type NpcMemory = z.infer<typeof NpcMemory>;
