import type { NpcKey } from "@xom/protocol";
import { librarianTools } from "./librarian.ts";

const str = { type: "string" };
const bool = { type: "boolean" };
const instant = {
  type: "string",
  description: "ISO 8601 timestamp in UTC, converted from the space time zone",
};
const range = { from: instant, to: instant };
const room = { roomId: str };
const eventId = { meetupId: str };
const fields = {
  title: str,
  description: str,
  kind: { enum: ["meeting", "work", "fun", "other"], type: "string" },
  startsAt: instant,
  endsAt: instant,
  zoneId: str,
  reserveZone: bool,
};
function tool(
  name: string,
  description: string,
  properties: Record<string, unknown> = {},
  required: string[] = [],
) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: { type: "object", properties, required, additionalProperties: false },
    },
  };
}
const rooms = tool(
  "get_rooms",
  "Get current room names, IDs, accessibility and map keys. Use actual IDs, never guess.",
);
const preferences = tool(
  "remember_preferences",
  "Only when explicitly asked to remember something for future conversations. Only An may save meeting preferences.",
  {
    address: str,
    durationMinutes: { type: "integer" },
    preferredRoom: str,
    reserveRoom: bool,
    preferredTime: { type: "object", properties: { from: str, to: str }, required: ["from", "to"] },
  },
);
const reception = [
  rooms,
  preferences,
  tool("get_space_info", "Read current space profile and level"),
  tool("get_space_fund", "Read space fund balance and total contributions"),
  tool("get_room_info", "Look up a room by ID including visible occupants", room, ["roomId"]),
  tool("search_members", "Find by name, handle or role", { query: str }),
  tool("get_member_info", "Find a member by name or handle", { query: str }, ["query"]),
  tool("get_online_members", "List visible online members and rooms"),
  tool("get_events", "Read events visible to the member. Defaults to today.", range),
  tool("get_event_details", "Read a specific event", eventId, ["meetupId"]),
  tool("find_available_room", "Find rooms with no conflicting reservation in the requested period", range, [
    "from",
    "to",
  ]),
  tool(
    "create_event",
    "Prepare an event for confirmation. Ask for missing details. Use get_rooms first if a room was requested.",
    fields,
    ["title", "startsAt", "endsAt"],
  ),
  tool(
    "update_event",
    "Prepare edits for confirmation. Specify only changed fields.",
    { ...eventId, ...fields },
    ["meetupId"],
  ),
  tool("cancel_event", "Propose cancellation for confirmation", eventId, ["meetupId"]),
  tool(
    "rsvp_event",
    "Propose an RSVP for confirmation",
    { ...eventId, answer: { type: "string", enum: ["yes", "maybe", "no"] } },
    ["meetupId", "answer"],
  ),
];
const entertainment = [
  rooms,
  preferences,
  tool("play_table_tennis", "Accept a table tennis invitation only when requested"),
  tool("go_to_place", "Walk to a room using its ID from get_rooms, or lobby", room, ["roomId"]),
  tool("follow_player", "Follow the requesting player when asked"),
  tool("stop_following", "Stop following this player"),
  tool("get_radio_playlist", "Read the playlist and playback state"),
  tool("play_radio_track", "Offer playback of a track from get_radio_playlist", { trackId: str }, [
    "trackId",
  ]),
  tool("skip_radio_track", "Offer to skip to the next track"),
  tool("stop_radio", "Offer to stop playback"),
  tool(
    "start_quiz",
    "Generate five distinct accurate questions in Vietnamese on the requested topic and difficulty. Do not reveal answers inside the question. correct is a zero-based index.",
    {
      questions: {
        type: "array",
        minItems: 5,
        maxItems: 5,
        items: {
          type: "object",
          properties: {
            question: str,
            choices: { type: "array", items: str, minItems: 4, maxItems: 4 },
            correct: { type: "integer", minimum: 0, maximum: 3 },
            explanation: str,
          },
          required: ["question", "choices", "correct", "explanation"],
          additionalProperties: false,
        },
      },
    },
    ["questions"],
  ),
];
export function npcTools(key: NpcKey) {
  return key === "an" ? reception : key === "muc" ? librarianTools : entertainment;
}
