import { Controller, Delete, Get, Header, HttpCode, Inject, Post, Put, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { Db } from "@xom/db";
import {
  addRadioDiscTrack,
  completeRadioTrack,
  createRadioTrack,
  deleteRadioTrack,
  getRadioTrackStream,
  listRadioTracks,
  orderRadioTracks,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, OBJECT_STORE, RATE_LIMITER } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class RadioTracksController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(RATE_LIMITER) private rateLimiter: RateLimiter,
    @Inject(EVENT_BUS) private eventBus: EventBus,
  ) {}

  private get deps() {
    return {
      db: this.db,
      clock: this.clock,
      ids: this.ids,
      objectStore: this.objectStore,
      rateLimiter: this.rateLimiter,
      eventBus: this.eventBus,
    };
  }

  @Put("spaces/:spaceId/radio-tracks/discs/:discId")
  async addDisc(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId, discId } = contract("addRadioDiscTrack").params(req.params);
    return contract("addRadioDiscTrack").response(await addRadioDiscTrack(this.deps, actor, spaceId, discId));
  }

  @Post("spaces/:spaceId/radio-tracks")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("createRadioTrack").params(req.params);
    const body = contract("createRadioTrack").body(req.body);
    return contract("createRadioTrack").response(await createRadioTrack(this.deps, actor, spaceId, body));
  }

  @Post("radio-tracks/:trackId/complete")
  @HttpCode(200)
  async complete(@Req() req: Request, @AuthUserId() actor: string) {
    const { trackId } = contract("completeRadioTrack").params(req.params);
    contract("completeRadioTrack").body(req.body);
    return contract("completeRadioTrack").response(await completeRadioTrack(this.deps, actor, trackId));
  }

  @Get("spaces/:spaceId/radio-tracks")
  @Header("Cache-Control", "private, no-store")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listRadioTracks").params(req.params);
    return contract("listRadioTracks").response(await listRadioTracks(this.deps, actor, spaceId));
  }

  @Put("spaces/:spaceId/radio-tracks/order")
  async order(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("orderRadioTracks").params(req.params);
    const { trackIds } = contract("orderRadioTracks").body(req.body);
    return contract("orderRadioTracks").response(await orderRadioTracks(this.deps, actor, spaceId, trackIds));
  }

  @Delete("radio-tracks/:trackId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actor: string) {
    const { trackId } = contract("deleteRadioTrack").params(req.params);
    await deleteRadioTrack(this.deps, actor, trackId);
  }

  @Get("radio-tracks/:trackId/stream")
  @Header("Cache-Control", "private, no-store")
  async stream(@Req() req: Request, @AuthUserId() actor: string) {
    const { trackId } = contract("getRadioTrackStream").params(req.params);
    return contract("getRadioTrackStream").response(await getRadioTrackStream(this.deps, actor, trackId));
  }
}
