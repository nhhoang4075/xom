import { expect, test } from "bun:test";
import { parseNpcAnswer } from "#src/npc/gateway.ts";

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
