import { describe, expect, test } from "bun:test";
import { clientExamples, serverExamples } from "../src/examples.ts";
import { ClientMessage, messageDefByType, ServerMessage } from "../src/realtime/index.ts";

describe("map ping protocol", () => {
  test("accepts valid messages in both tagged unions", () => {
    expect(ClientMessage.parse(clientExamples["map_ping:send"])).toEqual(clientExamples["map_ping:send"]);
    expect(ServerMessage.parse(serverExamples["map_ping:shown"])).toEqual(serverExamples["map_ping:shown"]);
  });

  test("rejects malformed and out-of-range map coordinates", () => {
    for (const x of [-1, 1.5, Number.NaN, Infinity, 1_000_001, "10"]) {
      expect(ClientMessage.safeParse({ type: "map_ping:send", x, y: 0 }).success).toBe(false);
    }
  });

  test("limits sending to one message per second and declares the room audience", () => {
    expect(messageDefByType.get("map_ping:send")?.rate).toEqual({ max: 1, perMs: 1_000 });
    expect(messageDefByType.get("map_ping:shown")?.audience).toBe(
      "joined occupants of the room or of the lobby",
    );
  });
});
