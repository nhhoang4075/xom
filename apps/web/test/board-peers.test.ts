import { describe, expect, test } from "bun:test";
import { peersOf } from "#src/lib/collab/peers.ts";
import { revivePresence } from "#src/lib/collab/presence.ts";

const user = { userId: "01a250b9-29a1-7614-b563-86c6d84afca2", name: "An" };

describe("board presence from other browsers", () => {
  test("keeps a well formed peer and skips yourself", () => {
    const states = new Map<number, unknown>([
      [1, { user }],
      [2, { user, pointer: { x: 1, y: 2, tool: "laser" }, button: "down" }],
    ]);
    expect(peersOf(states, 1)).toEqual([
      { clientId: 2, user, pointer: { x: 1, y: 2, tool: "laser" }, button: "down" },
    ]);
  });

  test("drops a malformed user and malformed fields", () => {
    const states = new Map<number, unknown>([
      [2, null],
      [3, { user: { userId: "x", name: "An" } }],
      [4, { user: { userId: user.userId, name: { toString: 1 } } }],
      [5, { user, pointer: { x: "1", y: 2 }, button: "held", selected: [1] }],
    ]);
    expect(peersOf(states, 1)).toEqual([{ clientId: 5, user }]);
  });
});

describe("presence of a board that is opened again", () => {
  test("gets an empty state back so that its fields are accepted again", () => {
    let state: Record<string, unknown> | null = null;
    const awareness = {
      getLocalState: () => state,
      setLocalState: (next: Record<string, unknown>) => {
        state = next;
      },
    };
    revivePresence(awareness);
    expect(state as unknown).toEqual({});
    state = { user };
    revivePresence(awareness);
    expect(state as unknown).toEqual({ user });
  });
});
