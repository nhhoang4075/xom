import type { NpcLine, TableTennisMemory } from "@xom/protocol";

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
export type NpcAnswer =
  | { type: "text"; text: string }
  | { type: "play_table_tennis" }
  | { type: "get_today_schedule" }
  | { type: "find_place"; place: NpcPlace };
export type NpcAssistant = (input: {
  score: Omit<TableTennisMemory, "lastMatchId"> | null;
  displayName: string;
  role: string;
  history: NpcLine[];
  text: string;
}) => Promise<NpcAnswer>;
