import { z } from "zod";

export const NpcRequest = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["talk", "invite", "cancel"]) }),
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
  userId: z.uuid(),
  status: z.enum(["idle", "talking", "walking", "waiting", "playing", "busy"]),
  text: z.string().optional(),
  place: z.object({ x: z.number(), y: z.number(), name: z.string() }).optional(),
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
export const NpcMemory = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("table_tennis"), version: z.literal(1), data: TableTennisMemory }),
]);
export type NpcMemory = z.infer<typeof NpcMemory>;
