import type { NpcKey, NpcLine, TableTennisMemory } from "@xom/protocol";

export const NPC_PLACES = [
  "meeting-a",
  "meeting-b",
  "focus",
  "pantry",
  "garden",
  "event-hall",
  "table_tennis",
  "lobby",
  "whiteboard",
  "cabinet",
  "radio",
] as const;
export type NpcPlace = (typeof NPC_PLACES)[number];
export type NpcAnswer = { type: "text"; text: string } | { type: "play_table_tennis" };
export type NpcAssistant = (input: {
  npcKey?: NpcKey;
  context?: string;
  execute?: (name: string, args: Record<string, unknown>) => Promise<{ content: string; done?: boolean }>;
  score: Omit<TableTennisMemory, "lastMatchId"> | null;
  displayName: string;
  role: string;
  history: NpcLine[];
  text: string;
}) => Promise<NpcAnswer>;
