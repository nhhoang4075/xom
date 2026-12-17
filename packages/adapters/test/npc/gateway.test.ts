import { afterEach, expect, test } from "bun:test";
import { createNpcGateway, parseNpcAnswer, tableTennisFacts } from "#src/npc/gateway.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function call(name: string, args: unknown = {}) {
  return { function: { name, arguments: JSON.stringify(args) } };
}

test("NPC accepts a single known action and validates its arguments", () => {
  for (const name of ["play_table_tennis", "get_today_schedule"] as const) {
    expect(parseNpcAnswer({ tool_calls: [call(name)] })).toEqual({ type: name });
    expect(() => parseNpcAnswer({ tool_calls: [call(name, { userId: "other" })] })).toThrow();
  }
  expect(parseNpcAnswer({ tool_calls: [call("find_place", { place: "table_tennis" })] })).toEqual({
    type: "find_place",
    place: "table_tennis",
  });
  expect(() => parseNpcAnswer({ tool_calls: [call("find_place", { place: "unknown" })] })).toThrow();
  expect(() => parseNpcAnswer({ tool_calls: [call("start_focus")] })).toThrow();
  expect(() =>
    parseNpcAnswer({ tool_calls: [call("play_table_tennis"), call("get_today_schedule")] }),
  ).toThrow();
  expect(parseNpcAnswer({ content: "Hello" })).toEqual({ type: "text", text: "Hello" });
});

test("table tennis facts describe a finished match and the totals", () => {
  expect(tableTennisFacts(null)).toBeNull();
  expect(tableTennisFacts({ playerScore: 7, npcScore: 6, wins: 3, losses: 1 })).toEqual({
    lastMatch: { playerPoints: 7, mayPoints: 6, winner: "player" },
    totalWins: { player: 3, may: 1 },
  });
  expect(tableTennisFacts({ playerScore: 4, npcScore: 7, wins: 0, losses: 2 })?.lastMatch.winner).toBe("may");
});

test("NPC text drops markdown emphasis marks", () => {
  expect(parseNpcAnswer({ content: "Cậu đang dẫn **7–6** nhé" })).toEqual({
    type: "text",
    text: "Cậu đang dẫn 7–6 nhé",
  });
});

test("the NPC gateway leaves room for a long Vietnamese reply", async () => {
  let body: { max_tokens?: number } = {};
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return Response.json({ choices: [{ message: { content: "Ván sau tớ không nhường đâu nhé." } }] });
  }) as unknown as typeof fetch;

  const answer = await createNpcGateway("key")({
    displayName: "An",
    role: "member",
    history: [],
    text: "Chơi nữa không?",
    score: null,
  });

  expect(answer).toEqual({ type: "text", text: "Ván sau tớ không nhường đâu nhé." });
  expect(body.max_tokens).toBe(2048);
});
