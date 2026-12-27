import { TABLE_TENNIS_WIN_SCORE, type TableTennisMatch, type TableTennisSeat } from "@xom/protocol/realtime";
import { GROUND_ELEVATION } from "#src/sim/elevation.ts";
import { TABLE_TENNIS_SEATS } from "#src/sim/interactable.ts";
import type { SimMap } from "#src/sim/map.ts";
import { pointInShape } from "#src/sim/shapes.ts";
import { emptyResult, reject, toUser } from "#src/sim/space/sim-replies.ts";
import { type Avatar, GRACE_MS, type SimResult } from "#src/sim/space/sim-types.ts";
import {
  type Ball,
  fieldCenter,
  type Hitter,
  otherSeat,
  serve,
  servePosition,
  stepBall,
  stepPaddle,
  type TableTennisShot,
} from "./rally.ts";

const WAIT_MS = 120_000;
export const SERVE_TIMEOUT_MS = 5_000;
export const SERVE_LOCK_MS = 600;
export const SWING_WINDOW_MS = 240;
export const SWING_COOLDOWN_MS = 350;
const RESULT_MS = 30_000;

type Player = NonNullable<TableTennisMatch["north"]> & {
  target: number;
  vx: number;
  swingUntil: number;
  swingSpin: number;
  cooldownUntil: number;
};
type MatchPhase = "waiting" | "serve" | "playing" | "result";
type Match = {
  id: string;
  tableKey: string;
  phase: MatchPhase;
  players: Record<TableTennisSeat, Player | null>;
  ball: Ball;
  serving: TableTennisSeat;
  rally: number;
  lastShot: TableTennisShot | null;
  lastBounce: { x: number; y: number; seq: number } | null;
  bounceSeq: number;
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
        ball: servePosition("north", fieldCenter().x),
        serving: "north",
        rally: 0,
        lastShot: null,
        lastBounce: null,
        bounceSeq: 0,
        winner: null,
        deadline: now + WAIT_MS,
        disconnected: new Map(),
        pausedAt: null,
      };
      this.matches.set(tableKey, match);
    }
    const x = fieldCenter().x;
    match.players[seat] = {
      userId,
      name: avatar.displayName,
      x,
      target: x,
      score: 0,
      ready: false,
      ...idle(),
    };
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

  swing(userId: string, id: string, spin: number, now: number): SimResult {
    const r = emptyResult();
    const current = this.seats.get(userId);
    if (current?.match.id !== id || current.match.pausedAt !== null || !Number.isFinite(spin)) return r;
    const { match, seat } = current;
    const player = match.players[seat];
    const opponent = match.players[otherSeat(seat)];
    if (!player || !opponent || (match.phase !== "serve" && match.phase !== "playing")) return r;
    if (now < player.cooldownUntil || this.serveLocked(match, now)) return r;
    const swingSpin = Math.min(1, Math.max(-1, spin));
    player.swingSeq += 1;
    player.cooldownUntil = now + SWING_COOLDOWN_MS;
    if (match.phase === "serve") {
      if (seat === match.serving) this.launchServe(match, player, swingSpin);
    } else {
      player.swingUntil = now + SWING_WINDOW_MS;
      player.swingSpin = swingSpin;
    }
    return this.broadcast(r, match);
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
        Object.assign(player, { x, target: x, score: 0, ready: false, ...idle() });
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
      const { north, south } = match.players;
      if (match.deadline !== null && now >= match.deadline && match.phase !== "serve") {
        this.end(r, match, null);
        continue;
      }
      if (!north || !south || (match.phase !== "playing" && match.phase !== "serve")) continue;
      for (const player of [north, south]) {
        const x = stepPaddle(player.x, player.target);
        player.vx = x - player.x;
        player.x = x;
      }
      if (match.phase === "serve") {
        const server = match.players[match.serving];
        if (server && match.deadline !== null && now >= match.deadline) this.launchServe(match, server, 0, 0);
        else if (server) match.ball.x = server.x;
      } else {
        this.playPoint(match, { north, south }, now);
      }
      this.broadcast(r, match);
    }
  }

  private playPoint(match: Match, players: Record<TableTennisSeat, Player>, now: number): void {
    const hitter = (p: Player): Hitter => ({
      x: p.x,
      vx: p.vx,
      swingSpin: now < p.swingUntil ? p.swingSpin : null,
    });
    const step = stepBall(
      match.ball,
      { north: hitter(players.north), south: hitter(players.south) },
      match.rally,
    );
    if (step.bounce) {
      match.bounceSeq += 1;
      match.lastBounce = { ...step.bounce, seq: match.bounceSeq };
    }
    if (step.hit) {
      match.rally += 1;
      match.lastShot = step.hit.shot;
      players[step.hit.seat].swingUntil = 0;
    }
    if (!step.point) return;
    const scorer = players[step.point];
    scorer.score += 1;
    match.rally = 0;
    if (scorer.score >= TABLE_TENNIS_WIN_SCORE) {
      match.phase = "result";
      match.winner = step.point;
      match.deadline = now + RESULT_MS;
    } else {
      match.serving = otherSeat(match.serving);
      this.resetPoint(match, now);
    }
  }

  private serveLocked(match: Match, now: number): boolean {
    if (match.phase !== "serve" || match.deadline === null) return false;
    return now < match.deadline - SERVE_TIMEOUT_MS + SERVE_LOCK_MS;
  }

  private launchServe(match: Match, server: Player, spin: number, paddleVx = server.vx): void {
    match.lastShot = serve(match.ball, match.serving, { x: server.x, vx: paddleVx, swingSpin: null }, spin);
    match.phase = "playing";
    match.deadline = null;
  }

  private resetPoint(match: Match, now: number): void {
    const server = match.players[match.serving];
    match.ball = servePosition(match.serving, server?.x ?? fieldCenter().x);
    match.rally = 0;
    match.lastShot = null;
    match.phase = "serve";
    match.deadline = now + SERVE_TIMEOUT_MS;
    for (const player of [match.players.north, match.players.south])
      if (player) Object.assign(player, { swingUntil: 0, cooldownUntil: 0 });
  }

  private expiredSeat(match: Match, now: number): TableTennisSeat | undefined {
    return TABLE_TENNIS_SEATS.find((seat) => now >= (match.disconnected.get(seat) ?? Infinity));
  }

  private snapshot(match: Match): TableTennisMatch {
    function player(p: Player | null) {
      return p
        ? { userId: p.userId, name: p.name, x: p.x, score: p.score, ready: p.ready, swingSeq: p.swingSeq }
        : null;
    }
    return {
      matchId: match.id,
      tableKey: match.tableKey,
      phase: match.pausedAt === null ? match.phase : "paused",
      north: player(match.players.north),
      south: player(match.players.south),
      ball: { x: match.ball.x, y: match.ball.y, z: match.ball.z, spin: match.ball.spin },
      rally: match.rally,
      lastShot: match.lastShot,
      lastBounce: match.lastBounce,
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

function idle() {
  return { vx: 0, swingSeq: 0, swingUntil: 0, swingSpin: 0, cooldownUntil: 0 };
}
