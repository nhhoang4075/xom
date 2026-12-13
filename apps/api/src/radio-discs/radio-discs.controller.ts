import { Controller, Get, Header, HttpCode, Inject, Post, Req } from "@nestjs/common";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Db } from "@xom/db";
import { AppError, getRadioDiscAudio, listRadioDiscs, purchaseRadioDisc } from "@xom/services";
import type { Request } from "express";
import { DB, IDS, OBJECT_STORE } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class RadioDiscsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
  ) {}

  @Get("spaces/:spaceId/radio-discs")
  @Header("Cache-Control", "private, no-store")
  async list(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listRadioDiscs").params(req.params);
    return contract("listRadioDiscs").response(await listRadioDiscs({ db: this.db }, spaceId, actor));
  }

  @Get("spaces/:spaceId/radio-discs/:discId/preview")
  @Header("Cache-Control", "private, no-store")
  async preview(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId, discId } = contract("previewRadioDisc").params(req.params);
    return contract("previewRadioDisc").response(
      await getRadioDiscAudio(
        { db: this.db, objectStore: this.objectStore },
        actor,
        spaceId,
        discId,
        "preview",
      ),
    );
  }

  @Post("radio-disc-purchases")
  @HttpCode(200)
  async purchase(@Req() req: Request, @AuthUserId() actor: string) {
    const key = req.header("idempotency-key");
    if (!key) throw new AppError("idempotency_key_missing", "Thiếu header Idempotency-Key.");
    const body = contract("purchaseRadioDisc").body(req.body);
    return contract("purchaseRadioDisc").response(
      await purchaseRadioDisc({ db: this.db, ids: this.ids }, actor, key, body),
    );
  }

  @Get("spaces/:spaceId/radio-discs/:discId/stream")
  @Header("Cache-Control", "private, no-store")
  async stream(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId, discId } = contract("streamRadioDisc").params(req.params);
    return contract("streamRadioDisc").response(
      await getRadioDiscAudio({ db: this.db, objectStore: this.objectStore }, actor, spaceId, discId, "full"),
    );
  }
}
