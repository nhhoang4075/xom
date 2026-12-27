import { Controller, Delete, Get, Header, HttpCode, Inject, Post, Req } from "@nestjs/common";
import { createDocumentExtractor } from "@xom/adapters/documents/extractor";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Db } from "@xom/db";
import {
  completeFile,
  createFile,
  deleteFile,
  getChatImage,
  getFile,
  getFileDownload,
  getFilePreview,
  getFileQuota,
  listSpaceFiles,
  purgeFile,
  restoreFile,
  type ServiceConfig,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, OBJECT_STORE, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

const documents = createDocumentExtractor();

@Controller()
export class FilesController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  private get deps() {
    return {
      db: this.db,
      clock: this.clock,
      ids: this.ids,
      objectStore: this.objectStore,
      eventBus: this.eventBus,
      config: this.serviceConfig,
    };
  }

  @Post("spaces/:spaceId/files")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("createFile").params(req.params);
    const body = contract("createFile").body(req.body);
    return contract("createFile").response(await createFile(this.deps, actor, spaceId, body));
  }

  @Post("files/:fileId/complete")
  @HttpCode(200)
  async complete(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("completeFile").params(req.params);
    return contract("completeFile").response(await completeFile(this.deps, actor, fileId));
  }

  @Get("spaces/:spaceId/files")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listSpaceFiles").params(req.params);
    const query = contract("listSpaceFiles").query(req.query);
    return contract("listSpaceFiles").response(await listSpaceFiles(this.deps, actor, spaceId, query));
  }

  @Get("spaces/:spaceId/file-quota")
  async quota(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("getFileQuota").params(req.params);
    const query = contract("getFileQuota").query(req.query);
    return contract("getFileQuota").response(await getFileQuota(this.deps, actor, spaceId, query));
  }

  @Get("files/:fileId")
  async get(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("getFile").params(req.params);
    return contract("getFile").response(await getFile(this.deps, actor, fileId));
  }

  @Get("files/:fileId/chat-image")
  @Header("Cache-Control", "private, no-store")
  async chatImage(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("getChatImage").params(req.params);
    return contract("getChatImage").response(await getChatImage(this.deps, actor, fileId));
  }

  @Get("files/:fileId/download")
  async download(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("getFileDownload").params(req.params);
    return contract("getFileDownload").response(await getFileDownload(this.deps, actor, fileId));
  }

  @Get("files/:fileId/preview")
  async preview(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("getFilePreview").params(req.params);
    const result = await getFilePreview({ ...this.deps, documents }, actor, fileId);
    return contract("getFilePreview").response(result);
  }

  @Delete("files/:fileId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("deleteFile").params(req.params);
    await deleteFile(this.deps, actor, fileId);
  }

  @Delete("files/:fileId/permanent")
  @HttpCode(204)
  async purge(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("purgeFile").params(req.params);
    await purgeFile(this.deps, actor, fileId);
  }

  @Post("files/:fileId/restore")
  @HttpCode(200)
  async restore(@Req() req: Request, @AuthUserId() actor: string) {
    const { fileId } = contract("restoreFile").params(req.params);
    return contract("restoreFile").response(await restoreFile(this.deps, actor, fileId));
  }
}
