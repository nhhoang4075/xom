import { TABLE_TENNIS_WIN_SCORE, type TableTennisMatch, type TableTennisSeat } from "@xom/protocol/realtime";
import { GROUND_ELEVATION } from "#src/sim/elevation.ts";
import { TABLE_TENNIS_SEATS } from "#src/sim/interactable.ts";
import type { SimMap } from "#src/sim/map.ts";
import { pointInShape } from "#src/sim/shapes.ts";
import { emptyResult, reject, toUser } from "#src/sim/space/sim-replies.ts";
import { type Avatar, GRACE_MS, type SimResult } from "#src/sim/space/sim-types.ts";
import { type Ball, fieldCenter, otherSeat, serveBall, stepBall, stepPaddle } from "./rally.ts";

const WAIT_MS = 120_000;
const SERVE_MS = 1_000;
const RESULT_MS = 30_000;

type Player = NonNullable<TableTennisMatch["north"]> & { target: number };
type MatchPhase = "waiting" | "serve" | "playing" | "result";
type Match = {
  id: string;
  tableKey: string;
  phase: MatchPhase;
  players: Record<TableTennisSeat, Player | null>;
  ball: Ball;
  serving: TableTennisSeat;
  winner: TableTennisSeat | null;
  deadline: number | null;
  disconnected: Map<TableTennisSeat, number>;
  pausedAt: number | null;
};

export class TableTennis {
  private readonly matches = new Map<string, Match>();
  private readonly seats = new Map<string, { match: Match; seat: TableTennisSeat }>();

  constructor(
    private readonly map: SimMap,
    private readonly newId: () => string,
  ) {}

  has(userId: string): boolean {
    return this.seats.has(userId);
  }

  join(avatar: Avatar | undefined, userId: string, tableKey: string, now: number): SimResult {
    const r = emptyResult();
    const ref = "table_tennis:join";
    if (!avatar || avatar.graceUntil !== null || avatar.isVisitor || avatar.role === "guest")
      return reject(r, userId, ref, { code: "forbidden" });
    const current = this.seats.get(userId);
    if (current) {
      if (current.match.tableKey !== tableKey) return reject(r, userId, ref, { code: "conflict" });
      this.send(r, userId, this.snapshot(current.match));
      return r;
    }
    const table = this.map.interactables.find(
      (i) => i.function === "table_tennis" && i.interactableKey === tableKey,
    );
    if (!table) return reject(r, userId, ref, { code: "not_found" });
    const index = table.shapes.findIndex((shape) => pointInShape(shape, avatar.x, avatar.y - 1));
    const seat = TABLE_TENNIS_SEATS[index];
    if (!seat || (table.elevation ?? GROUND_ELEVATION) !== avatar.elevation)
      return reject(r, userId, ref, { code: "forbidden" });

    let match = this.matches.get(tableKey);
    if (match && (match.players[seat] || match.phase !== "waiting" || match.pausedAt !== null))
      return reject(r, userId, ref, { code: "conflict" });
    if (!match) {
      match = {
        id: this.newId(),
        tableKey,
        phase: "waiting",
        players: { north: null, south: null },
        ball: serveBall("north", 0),
        serving: "north",
        winner: null,
        deadline: now + WAIT_MS,
        disconnected: new Map(),
        pausedAt: null,
      };
      this.matches.set(tableKey, match);
    }
    const x = fieldCenter().x;
    match.players[seat] = { userId, name: avatar.displayName, x, target: x, score: 0, ready: false };
    this.seats.set(userId, { match, seat });
    if (match.players.north && match.players.south) this.resetPoint(match, now);
    return this.broadcast(r, match);
  }

  aim(userId: string, id: string, x: number): SimResult {
    const current = this.seats.get(userId);
    if (current?.match.id === id && current.match.pausedAt === null && Number.isFinite(x)) {
      const player = current.match.players[current.seat];
      if (player && (current.match.phase === "playing" || current.match.phase === "serve")) player.target = x;
    }
    return emptyResult();
  }

  rematch(userId: string, id: string, now: number): SimResult {
    const r = emptyResult();
    const current = this.seats.get(userId);
    if (!current || current.match.id !== id) return r;
    const { match, seat } = current;
    if (match.phase !== "result" || match.pausedAt !== null) return r;
    const player = match.players[seat];
    if (player) player.ready = true;
    if (match.players.north?.ready && match.players.south?.ready) {
      match.id = this.newId();
      match.winner = null;
      match.serving = "north";
      const x = fieldCenter().x;
      for (const player of [match.players.north, match.players.south]) {
        Object.assign(player, { x, target: x, score: 0, ready: false });
      }
      this.resetPoint(match, now);
    }
    return this.broadcast(r, match);
  }

  disconnect(userId: string, now: number, r: SimResult): void {
    const current = this.seats.get(userId);
    if (!current) return;
    const { match, seat } = current;
    if (match.disconnected.has(seat)) return;
    match.disconnected.set(seat, now + GRACE_MS);
    match.pausedAt ??= now;
    this.broadcast(r, match);
  }

  resume(userId: string, now: number, r: SimResult): void {
    const current = this.seats.get(userId);
    if (!current) return;
    const { match, seat } = current;
    const expired = this.expiredSeat(match, now);
    if (expired) {
      this.end(r, match, expired);
      return;
    }
    match.disconnected.delete(seat);
    if (match.disconnected.size === 0 && match.pausedAt !== null) {
      if (match.deadline !== null) match.deadline += now - match.pausedAt;
      match.pausedAt = null;
    }
    this.broadcast(r, match);
  }

  leave(userId: string, r: SimResult, id?: string): SimResult {
    const current = this.seats.get(userId);
    if (!current || (id !== undefined && current.match.id !== id)) return r;
    this.end(r, current.match, current.seat);
    return r;
  }

  tick(now: number, r: SimResult): void {
    for (const match of this.matches.values()) {
      const expired = this.expiredSeat(match, now);
      if (expired) {
        this.end(r, match, expired);
        continue;
      }
      if (match.pausedAt !== null) continue;
      if (match.deadline !== null && now >= match.deadline) {
        if (match.phase !== "serve") {
          this.end(r, match, null);
          continue;
        }
        match.phase = "playing";
        match.deadline = null;
      }
      const { north, south } = match.players;
      if (!north || !south || (match.phase !== "playing" && match.phase !== "serve")) continue;
      for (const player of [north, south]) player.x = stepPaddle(player.x, player.target);
      if (match.phase === "playing") {
        const point = stepBall(match.ball, { north: north.x, south: south.x });
        if (point) {
          const player = point === "north" ? north : south;
          player.score += 1;
          if (player.score >= TABLE_TENNIS_WIN_SCORE) {
            match.phase = "result";
            match.winner = point;
            match.deadline = now + RESULT_MS;
          } else {
            match.serving = otherSeat(match.serving);
            this.resetPoint(match, now);
          }
        }
      }
      this.broadcast(r, match);
    }
  }

  private resetPoint(match: Match, now: number): void {
    match.ball = serveBall(
      match.serving,
      (match.players.north?.score ?? 0) + (match.players.south?.score ?? 0),
    );
    match.phase = "serve";
    match.deadline = now + SERVE_MS;
  }

  private expiredSeat(match: Match, now: number): TableTennisSeat | undefined {
    return TABLE_TENNIS_SEATS.find((seat) => now >= (match.disconnected.get(seat) ?? Infinity));
  }

  private snapshot(match: Match): TableTennisMatch {
    function player(p: Player | null) {
      return p ? { userId: p.userId, name: p.name, x: p.x, score: p.score, ready: p.ready } : null;
    }
    return {
      matchId: match.id,
      tableKey: match.tableKey,
      phase: match.pausedAt === null ? match.phase : "paused",
      north: player(match.players.north),
      south: player(match.players.south),
      ball: { x: match.ball.x, y: match.ball.y },
      serving: match.serving,
      winner: match.winner,
      departed: null,
      deadline: match.pausedAt === null ? match.deadline : Math.min(...match.disconnected.values()),
    };
  }

  private send(r: SimResult, userId: string, match: TableTennisMatch | null): void {
    r.out.push({ to: toUser(userId), message: { type: "table_tennis:state", match } });
  }

  private broadcast(r: SimResult, match: Match): SimResult {
    const view = this.snapshot(match);
    for (const player of Object.values(match.players)) if (player) this.send(r, player.userId, view);
    return r;
  }

  private end(r: SimResult, match: Match, departed: TableTennisSeat | null): void {
    const view: TableTennisMatch = { ...this.snapshot(match), phase: "ended", deadline: null, departed };
    this.matches.delete(match.tableKey);
    for (const seat of TABLE_TENNIS_SEATS) {
      const player = match.players[seat];
      if (!player) continue;
      this.seats.delete(player.userId);
      this.send(r, player.userId, departed === seat ? null : view);
    }
  }
}
