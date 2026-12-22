import { Controller, Delete, Get, HttpCode, Inject, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Db } from "@xom/db";
import {
  deleteRecording,
  getRecordingDownload,
  getRecordingPlayback,
  listSpaceRecordings,
  type ServiceConfig,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, OBJECT_STORE, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class RecordingsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(SERVICE_CONFIG) private config: ServiceConfig,
  ) {}

  @Get("spaces/:spaceId/recordings")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listSpaceRecordings").params(req.params);
    const query = contract("listSpaceRecordings").query(req.query);
    const page = await listSpaceRecordings(
      { db: this.db, clock: this.clock, config: this.config },
      actor,
      spaceId,
      query,
    );
    return contract("listSpaceRecordings").response(page);
  }

  @Get("recordings/:recordingId/download")
  async download(@Req() req: Request, @AuthUserId() actor: string) {
    const { recordingId } = contract("getRecordingDownload").params(req.params);
    return contract("getRecordingDownload").response(
      await getRecordingDownload(
        { db: this.db, clock: this.clock, objectStore: this.objectStore },
        actor,
        recordingId,
      ),
    );
  }

  @Get("recordings/:recordingId/playback")
  async playback(@Req() req: Request, @AuthUserId() actor: string) {
    const { recordingId } = contract("getRecordingPlayback").params(req.params);
    return contract("getRecordingPlayback").response(
      await getRecordingPlayback(
        { db: this.db, clock: this.clock, objectStore: this.objectStore },
        actor,
        recordingId,
      ),
    );
  }

  @Delete("recordings/:recordingId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actor: string) {
    const { recordingId } = contract("deleteRecording").params(req.params);
    await deleteRecording({ db: this.db, clock: this.clock }, actor, recordingId);
  }
}
