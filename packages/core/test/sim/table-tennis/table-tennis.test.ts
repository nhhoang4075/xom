import { expect, test } from "bun:test";
import { encodeServerMessage, type TableTennisMatch } from "@xom/protocol";
import { GRACE_MS, type SimResult, SpaceSim, TEAM_OFFICE_MAP_DATA } from "#src/sim/index.ts";
import {
  type Ball,
  type Hitter,
  serve,
  servePosition,
  stepBall,
  stepPaddle,
} from "#src/sim/table-tennis/rally.ts";
import { SERVE_LOCK_MS } from "#src/sim/table-tennis/table-tennis.ts";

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

const still = (x: number): Hitter => ({ x, vx: 0, swingSpin: null });
const flying = (over: Partial<Ball>): Ball => ({
  x: 500,
  y: 1590,
  z: 0,
  dx: 0,
  dy: 20,
  vz: 0,
  gravity: 0,
  spin: 0,
  bounced: true,
  ...over,
});

test("lines reflect the ball and a paddle returns it while a miss awards the opponent", () => {
  const ball = flying({ x: 990, dx: 20 });
  expect(stepBall(ball, { north: still(500), south: still(880) }, 0).hit).toEqual({
    seat: "south",
    shot: "normal",
  });
  expect(ball.dy).toBeLessThan(0);
  expect(ball.x).toBeLessThanOrEqual(1000);
  expect(stepBall(flying({ x: 50 }), { north: still(500), south: still(880) }, 0).point).toBe("north");
  expect(stepPaddle(500, 1000)).toBe(585);
  expect(stepPaddle(880, 1000)).toBe(880);
});

test("a swing in the sweet spot smashes 38% faster and lower, the edge adds 15%, no swing returns normally", () => {
  const hit = (offset: number, swingSpin: number | null, rally = 0) => {
    const ball = flying({});
    const step = stepBall(
      ball,
      { north: still(500), south: { x: 500 - offset * 120, vx: 0, swingSpin } },
      rally,
    );
    return { step, ball };
  };
  const base = 46 + 2;
  const plain = hit(0, null);
  expect(plain.step.hit?.shot).toBe("normal");
  expect(plain.ball.dy).toBeCloseTo(-base);
  const smash = hit(0.5, 0);
  expect(smash.step.hit?.shot).toBe("smash");
  expect(smash.ball.dy).toBeCloseTo(-base * 1.38);
  expect(smash.ball.vz).toBeLessThan(plain.ball.vz);
  const edge = hit(0.9, 0);
  expect(edge.step.hit?.shot).toBe("normal");
  expect(edge.ball.dy).toBeCloseTo(-base * 1.15);
  expect(hit(0.5, 0, 40).ball.dy).toBe(-124);
});

test("spin curves the ball each tick and a sideline halves and reverses it", () => {
  const ball = flying({ y: 800, dy: 20, dx: 0, spin: 1 });
  stepBall(ball, { north: still(500), south: still(500) }, 0);
  expect(ball.dx).toBeCloseTo(2.8);
  const wall = flying({ x: 995, y: 800, dx: 10, spin: 0.8 });
  stepBall(wall, { north: still(500), south: still(500) }, 0);
  expect(wall.spin).toBeCloseTo(-0.4);
  const spun = flying({});
  const step = stepBall(spun, { north: still(500), south: { x: 392, vx: 0, swingSpin: 0.9 } }, 0);
  expect(step.hit?.shot).toBe("spin");
  expect(spun.spin).toBeCloseTo(0.9);
});

test("a shot clears the net and bounces once on the opponent's half before the far paddle", () => {
  for (const swingSpin of [null, 0]) {
    const ball = flying({});
    stepBall(ball, { north: still(500), south: { x: 500, vx: 0, swingSpin } }, 3);
    const bounces: { x: number; y: number }[] = [];
    let netZ = -1;
    for (let i = 0; i < 60 && ball.y > 0; i++) {
      const before = ball.y;
      const step = stepBall(ball, { north: still(ball.x), south: still(500) }, 4);
      if (before > 800 && ball.y <= 800) netZ = ball.z;
      if (step.bounce) bounces.push(step.bounce);
      if (step.hit) break;
    }
    expect(netZ).toBeGreaterThan(24);
    expect(bounces).toHaveLength(1);
    expect(bounces[0]?.y).toBeLessThan(800);
  }
  const served = servePosition("north", 300);
  expect(served).toMatchObject({ x: 300, y: 90, z: 0 });
  expect(servePosition("south", 300).y).toBe(1510);
  expect(serve(served, "north", { x: 300, vx: 0, swingSpin: null }, 0)).toBe("normal");
  expect(served.dy).toBe(46);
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
  for (let i = 0; i < 3_000 && match.phase !== "result"; i++) {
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
    deadline: now() + 5000,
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

test("the server serves with a swing, waits up to five seconds, and swings respect the cooldown", () => {
  const { sim, connect, seat, tick, now } = setup();
  connect(north, 966);
  connect(south, 1076);
  seat(north);
  const start = view(seat(south));
  expect(start).toMatchObject({ phase: "serve", ball: { y: 90, z: 0 }, rally: 0, lastShot: null });
  expect(start.deadline).toBe(now() + 5000);
  const swing = (userId: string, spin = 0, matchId = start.matchId) =>
    sim.handle(userId, { type: "table_tennis:swing", matchId, spin }, now());
  expect(states(swing(visitor))).toEqual([]);
  expect(states(swing(north, 0, uid(999)))).toEqual([]);
  tick(SERVE_LOCK_MS - 67);
  expect(states(swing(north))).toEqual([]);
  tick(67);
  expect(view(swing(south))).toMatchObject({ phase: "serve", south: { swingSeq: 1 } });
  sim.handle(north, { type: "table_tennis:aim", matchId: start.matchId, x: 880 }, now());
  tick();
  const served = view(swing(north, 0.2));
  expect(served).toMatchObject({ phase: "playing", north: { swingSeq: 1 }, deadline: null });
  expect(served.ball.spin).toBeCloseTo(0.7);
  expect(served.lastShot).toBe("spin");
  expect(states(swing(north))).toEqual([]);
  tick(350);
  expect(view(swing(north)).north?.swingSeq).toBe(2);

  const auto = setup();
  auto.connect(north, 966);
  auto.connect(south, 1076);
  auto.seat(north);
  const pending = view(auto.seat(south));
  auto.sim.handle(north, { type: "table_tennis:aim", matchId: pending.matchId, x: 880 }, auto.now());
  const autoServe = view(auto.tick(5_000));
  expect(autoServe).toMatchObject({
    phase: "playing",
    north: { x: 585 },
    ball: { x: 585, spin: 0 },
    lastShot: "normal",
  });
  expect(view(auto.tick(67)).ball.x).toBe(585);
});

test("rally counts each return, resets on a point, and a bounce raises its sequence", () => {
  const { sim, connect, seat, tick, now } = setup();
  connect(north, 966);
  connect(south, 1076);
  seat(north);
  let match = view(seat(south));
  sim.handle(north, { type: "table_tennis:swing", matchId: match.matchId, spin: 0 }, now());
  let bestRally = 0;
  let lastSeq = 0;
  for (let i = 0; i < 400; i++) {
    const ballX = match.ball.x;
    sim.handle(north, { type: "table_tennis:aim", matchId: match.matchId, x: ballX }, now());
    sim.handle(south, { type: "table_tennis:aim", matchId: match.matchId, x: ballX }, now());
    match = view(tick());
    bestRally = Math.max(bestRally, match.rally);
    if (match.lastBounce) {
      expect(match.lastBounce.seq).toBeGreaterThanOrEqual(lastSeq);
      lastSeq = match.lastBounce.seq;
    }
  }
  expect(bestRally).toBeGreaterThanOrEqual(2);
  expect(lastSeq).toBeGreaterThanOrEqual(2);
  sim.handle(south, { type: "table_tennis:aim", matchId: match.matchId, x: 120 }, now());
  sim.handle(north, { type: "table_tennis:aim", matchId: match.matchId, x: 880 }, now());
  for (let i = 0; i < 200 && match.phase === "playing"; i++) match = view(tick());
  expect(match).toMatchObject({ phase: "serve", rally: 0 });
});
