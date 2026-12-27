import { Controller, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Db } from "@xom/db";
import { createReport, listSpaceReports, resolveReport, type ServiceConfig } from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, OBJECT_STORE, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class ReportsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Post("reports")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() reporter: string) {
    const body = contract("createReport").body(req.body ?? {});
    return contract("createReport").response(
      await createReport({ db: this.db, clock: this.clock, ids: this.ids }, reporter, body),
    );
  }

  @Get("spaces/:spaceId/reports")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listSpaceReports").params(req.params);
    const query = contract("listSpaceReports").query(req.query);
    return contract("listSpaceReports").response(
      await listSpaceReports({ db: this.db, config: this.serviceConfig }, actor, spaceId, query),
    );
  }

  @Patch("reports/:reportId")
  async resolve(@Req() req: Request, @AuthUserId() actor: string) {
    const { reportId } = contract("resolveReport").params(req.params);
    const body = contract("resolveReport").body(req.body ?? {});
    return contract("resolveReport").response(
      await resolveReport(
        {
          db: this.db,
          clock: this.clock,
          ids: this.ids,
          eventBus: this.eventBus,
          objectStore: this.objectStore,
        },
        actor,
        reportId,
        body,
      ),
    );
  }
}
