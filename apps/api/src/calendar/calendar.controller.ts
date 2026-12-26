import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import {
  cancelMeetup,
  cancelMeetupOccurrence,
  createMeetup,
  getMeetup,
  listAttendance,
  listMeetups,
  listRsvps,
  setRsvp,
  updateMeetup,
  updateMeetupOccurrence,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class CalendarController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
  ) {}

  @Get("spaces/:spaceId/meetups")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listMeetups").params(req.params);
    const query = contract("listMeetups").query(req.query);
    return contract("listMeetups").response(await listMeetups({ db: this.db }, actor, spaceId, query));
  }

  @Post("spaces/:spaceId/meetups")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("createMeetup").params(req.params);
    const body = contract("createMeetup").body(req.body ?? {});
    return contract("createMeetup").response(
      await createMeetup(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        actor,
        spaceId,
        body,
      ),
    );
  }

  @Get("meetups/:meetupId")
  async get(@Req() req: Request, @AuthUserId() actor: string) {
    const { meetupId } = contract("getMeetup").params(req.params);
    const { occurrence } = contract("getMeetup").query(req.query);
    return contract("getMeetup").response(await getMeetup({ db: this.db }, actor, meetupId, occurrence));
  }

  @Patch("meetups/:meetupId")
  async update(@Req() req: Request, @AuthUserId() actor: string) {
    const { meetupId } = contract("updateMeetup").params(req.params);
    const { occurrence } = contract("updateMeetup").query(req.query);
    const body = contract("updateMeetup").body(req.body ?? {});
    const deps = { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus };
    return contract("updateMeetup").response(
      occurrence === undefined
        ? await updateMeetup(deps, actor, meetupId, body)
        : await updateMeetupOccurrence(deps, actor, meetupId, occurrence, body),
    );
  }

  @Delete("meetups/:meetupId")
  @HttpCode(204)
  async cancel(@Req() req: Request, @AuthUserId() actor: string) {
    const { meetupId } = contract("cancelMeetup").params(req.params);
    const { occurrence } = contract("cancelMeetup").query(req.query);
    const deps = { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus };
    if (occurrence === undefined) await cancelMeetup(deps, actor, meetupId);
    else await cancelMeetupOccurrence(deps, actor, meetupId, occurrence);
  }

  @Put("meetups/:meetupId/rsvp")
  async rsvp(@Req() req: Request, @AuthUserId() actor: string) {
    const { meetupId } = contract("setRsvp").params(req.params);
    const body = contract("setRsvp").body(req.body ?? {});
    return contract("setRsvp").response(
      await setRsvp(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        actor,
        meetupId,
        body,
      ),
    );
  }

  @Get("meetups/:meetupId/rsvps")
  async rsvps(@Req() req: Request, @AuthUserId() actor: string) {
    const { meetupId } = contract("listRsvps").params(req.params);
    return contract("listRsvps").response(await listRsvps({ db: this.db }, actor, meetupId));
  }

  @Get("meetups/:meetupId/attendance")
  async attendance(@Req() req: Request, @AuthUserId() actor: string) {
    const { meetupId } = contract("listAttendance").params(req.params);
    const { occurrence } = contract("listAttendance").query(req.query);
    const deps = { db: this.db, clock: this.clock };
    return contract("listAttendance").response(await listAttendance(deps, actor, meetupId, occurrence));
  }
}
