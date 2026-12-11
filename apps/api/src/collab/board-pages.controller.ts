import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { CollabGateway } from "@xom/core/ports/collab-gateway";
import type { IdGenerator } from "@xom/core/ports/id";
import type { Db } from "@xom/db";
import {
  createBoardPage,
  deleteBoardPage,
  duplicateBoardPage,
  listBoardPages,
  openBoard,
  renameBoardPage,
  showBoardPage,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, COLLAB, DB, IDS } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class BoardPagesController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(COLLAB) private collab: CollabGateway,
  ) {}

  private get deps() {
    return { db: this.db, clock: this.clock, ids: this.ids, collab: this.collab };
  }

  @Get("spaces/:spaceId/board-pages")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listBoardPages").params(req.params);
    return contract("listBoardPages").response(await listBoardPages(this.deps, actor, spaceId));
  }

  @Post("spaces/:spaceId/board-pages")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("createBoardPage").params(req.params);
    const body = contract("createBoardPage").body(req.body);
    return contract("createBoardPage").response(await createBoardPage(this.deps, actor, spaceId, body));
  }

  @Patch("board-pages/:boardPageId")
  async rename(@Req() req: Request, @AuthUserId() actor: string) {
    const { boardPageId } = contract("renameBoardPage").params(req.params);
    const body = contract("renameBoardPage").body(req.body);
    return contract("renameBoardPage").response(await renameBoardPage(this.deps, actor, boardPageId, body));
  }

  @Delete("board-pages/:boardPageId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actor: string) {
    const { boardPageId } = contract("deleteBoardPage").params(req.params);
    await deleteBoardPage(this.deps, actor, boardPageId);
  }

  @Post("board-pages/:boardPageId/duplicate")
  @HttpCode(201)
  async duplicate(@Req() req: Request, @AuthUserId() actor: string) {
    const { boardPageId } = contract("duplicateBoardPage").params(req.params);
    return contract("duplicateBoardPage").response(await duplicateBoardPage(this.deps, actor, boardPageId));
  }

  @Put("space-items/:spaceItemId/board-page")
  async show(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceItemId } = contract("showBoardPage").params(req.params);
    const body = contract("showBoardPage").body(req.body);
    return contract("showBoardPage").response(await showBoardPage(this.deps, actor, spaceItemId, body));
  }

  @Post("space-items/:spaceItemId/board-page/open")
  @HttpCode(200)
  async open(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceItemId } = contract("openBoard").params(req.params);
    return contract("openBoard").response(await openBoard(this.deps, actor, spaceItemId));
  }
}
