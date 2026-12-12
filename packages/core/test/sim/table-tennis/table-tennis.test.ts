import { expect, test } from "bun:test";
import { encodeServerMessage, type TableTennisMatch } from "@xom/protocol";
import { GRACE_MS, type SimResult, SpaceSim, TEAM_OFFICE_MAP_DATA } from "#src/sim/index.ts";
import { stepBall, stepPaddle } from "#src/sim/table-tennis/rally.ts";

const tableKey = "pantry-table-tennis";
const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const north = uid(1);
const south = uid(2);
const visitor = uid(3);
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: null,
};

function setup() {
  let id = 10;
  const sim = new SpaceSim({
    spaceId: uid(100),
    map: TEAM_OFFICE_MAP_DATA,
    newId: () => uid(id++),
    random: () => 0.5,
  });
  let now = 100_000;
  const connect = (userId: string, y: number, role: "member" | "guest" = "member", x = 208) =>
    sim.join({ userId, displayName: "Member", handle: "member", look, role, savedPosition: { x, y } }, now);
  const seat = (userId: string) => sim.handle(userId, { type: "table_tennis:join", tableKey }, now);
  const tick = (ms = 67) => {
    now += ms;
    return sim.tick(now);
  };
  return { sim, connect, seat, tick, now: () => now };
}

function states(r: SimResult) {
  return r.out.flatMap(({ to, message }) =>
    message.type === "table_tennis:state" && to.kind === "users"
      ? [{ recipients: to.userIds, match: message.match }]
      : [],
  );
}

function view(r: SimResult): TableTennisMatch {
  const message = r.out.find(({ message }) => message.type === "table_tennis:state")?.message;
  if (message?.type !== "table_tennis:state" || !message.match) throw new Error("No match state");
  expect(() => encodeServerMessage(message)).not.toThrow();
  return message.match;
}

test("members join from opposite ends of the existing table and a third member cannot join", () => {
  const { sim, connect, seat, tick, now } = setup();
  connect(north, 966);
  connect(south, 1076);
  connect(visitor, 966, "member", 180);
  const waiting = view(seat(north));
  expect(waiting).toMatchObject({ phase: "waiting", north: { userId: north }, south: null });
  expect(view(seat(north)).matchId).toBe(waiting.matchId);
  expect(seat(visitor).out[0]?.message).toMatchObject({ type: "message:rejected", code: "conflict" });
  const started = seat(south);
  expect(view(started)).toMatchObject({ phase: "serve", serving: "north", south: { userId: south } });
  expect(states(started).map((o) => o.recipients)).toEqual([[north], [south]]);
  const x = sim.avatarOf(north)?.x;
  sim.handle(north, { type: "avatar:move", tick: 1, dx: 1, dy: 0 }, now());
  tick();
  expect(sim.avatarOf(north)?.x).toBe(x);
});

test("rejects guests, remote avatars and a table on a different elevation", () => {
  const { sim, connect, seat } = setup();
  connect(visitor, 966, "guest");
  connect(north, 930);
  expect(seat(visitor).out[0]?.message).toMatchObject({ type: "message:rejected", code: "forbidden" });
  expect(seat(north).out[0]?.message).toMatchObject({ type: "message:rejected", code: "forbidden" });
  sim.leave(visitor, 100_000);
  const map = {
    ...TEAM_OFFICE_MAP_DATA,
    interactables: TEAM_OFFICE_MAP_DATA.interactables?.map((i) =>
      i.interactableKey === tableKey ? { ...i, elevation: 1 } : i,
    ),
  };
  const elevated = new SpaceSim({ spaceId: uid(100), map, newId: () => uid(10), random: () => 0.5 });
  elevated.join(
    {
      userId: north,
      displayName: "Member",
      handle: "member",
      look,
      role: "member",
      savedPosition: { x: 208, y: 966 },
    },
    100_000,
  );
  expect(
    elevated.handle(north, { type: "table_tennis:join", tableKey }, 100_000).out[0]?.message,
  ).toMatchObject({ type: "message:rejected", code: "forbidden" });
});

test("lines reflect the ball and a paddle returns it while a miss awards the opponent", () => {
  const ball = { x: 990, y: 1590, dx: 20, dy: 20 };
  expect(stepBall(ball, { north: 500, south: 880 })).toBeNull();
  expect(ball.dy).toBeLessThan(0);
  expect(ball.x).toBeLessThan(1000);
  expect(stepBall({ x: 50, y: 1590, dx: 0, dy: 20 }, { north: 500, south: 880 })).toBe("north");
  expect(stepPaddle(500, 1000)).toBe(585);
  expect(stepPaddle(880, 1000)).toBe(880);
});

test("points alternate serve, first to seven wins, and only both players can start a rematch", () => {
  const { sim, connect, seat, tick, now } = setup();
  connect(north, 966);
  connect(south, 1076);
  seat(north);
  let match = view(seat(south));
  const matchId = match.matchId;
  const aim = (userId: string, x: number, id = matchId) =>
    sim.handle(userId, { type: "table_tennis:aim", matchId: id, x }, now());
  aim(north, 500);
  aim(south, 120);
  let lastTotal = 0;
  for (let i = 0; i < 1_000 && match.phase !== "result"; i++) {
    match = view(tick());
    const total = (match.north?.score ?? 0) + (match.south?.score ?? 0);
    expect(total - lastTotal).toBeLessThanOrEqual(1);
    if (total !== lastTotal && match.phase !== "result")
      expect(match.serving).toBe(total % 2 ? "south" : "north");
    lastTotal = total;
  }
  expect(match.phase).toBe("result");
  expect(match.winner && match[match.winner]?.score).toBe(7);
  const rematch = (userId: string) => sim.handle(userId, { type: "table_tennis:rematch", matchId }, now());
  expect(states(rematch(visitor))).toEqual([]);
  expect(view(rematch(north)).matchId).toBe(matchId);
  const replay = view(rematch(south));
  expect(replay).toMatchObject({ phase: "serve", north: { score: 0 }, south: { score: 0 } });
  expect(replay.matchId).not.toBe(matchId);
  aim(north, 0);
  expect(view(tick()).north?.x).toBe(500);
});

test("disconnect pauses and resumes the same match, expiry ends it, and a waiting seat can be released", () => {
  const { sim, connect, seat, tick, now } = setup();
  connect(north, 966);
  connect(south, 1076);
  seat(north);
  const match = view(seat(south));
  expect(view(sim.disconnect(north, now())).phase).toBe("paused");
  tick(10_000);
  expect(view(connect(north, 966))).toMatchObject({
    matchId: match.matchId,
    phase: "serve",
    deadline: now() + 1000,
  });
  sim.disconnect(north, now());
  const ended = states(tick(GRACE_MS));
  expect(ended.find((o) => o.recipients.includes(south))?.match).toMatchObject({
    phase: "ended",
    departed: "north",
  });
  const waiting = view(seat(south));
  expect(states(sim.handle(south, { type: "table_tennis:leave", matchId: waiting.matchId }, now()))).toEqual([
    { match: null, recipients: [south] },
  ]);
  expect(sim.hasTableTennisSeat(south)).toBe(false);
});
