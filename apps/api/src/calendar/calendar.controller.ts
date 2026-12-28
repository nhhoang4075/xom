import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Req, Res } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import { apiPath } from "@xom/protocol";
import {
  cancelMeetup,
  cancelMeetupOccurrence,
  createMeetup,
  getCalendarFeedToken,
  getMeetup,
  listAttendance,
  listMeetups,
  listRsvps,
  renderCalendarFeed,
  rotateCalendarFeedToken,
  type ServiceConfig,
  setRsvp,
  updateMeetup,
  updateMeetupOccurrence,
} from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { CLOCK, CONFIG, DB, EVENT_BUS, IDS, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class CalendarController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(CONFIG) private apiConfig: ApiConfig,
    @Inject(SERVICE_CONFIG) private config: ServiceConfig,
  ) {}

  private feedUrl(token: string): string {
    return new URL(apiPath(`/calendar-feeds/${token}`), this.apiConfig.apiOrigin).toString();
  }

  @Get("me/calendar-feed")
  async feed(@AuthUserId() actor: string) {
    const token = await getCalendarFeedToken(
      { db: this.db, clock: this.clock, ids: this.ids, config: this.config },
      actor,
    );
    return contract("getCalendarFeed").response({ url: this.feedUrl(token) });
  }

  @Post("me/calendar-feed/rotate")
  @HttpCode(200)
  async rotateFeed(@AuthUserId() actor: string) {
    const token = await rotateCalendarFeedToken(
      { db: this.db, clock: this.clock, ids: this.ids, config: this.config },
      actor,
    );
    return contract("rotateCalendarFeed").response({ url: this.feedUrl(token) });
  }

  @Get("calendar-feeds/:feedToken")
  async downloadFeed(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { feedToken } = contract("downloadCalendarFeed").params(req.params);
    const calendar = await renderCalendarFeed(
      { db: this.db, clock: this.clock, config: this.config },
      feedToken,
    );
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    return contract("downloadCalendarFeed").response(calendar);
  }

  @Get("spaces/:spaceId/meetups")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listMeetups").params(req.params);
    const query = contract("listMeetups").query(req.query);
    return contract("listMeetups").response(
      await listMeetups({ db: this.db, clock: this.clock }, actor, spaceId, query),
    );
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
    return contract("getMeetup").response(
      await getMeetup({ db: this.db, clock: this.clock }, actor, meetupId, occurrence),
    );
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
