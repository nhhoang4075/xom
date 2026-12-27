import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { Db } from "@xom/db";
import {
  createPhotoUpload,
  createPostPhotoUpload,
  deletePushSubscription,
  getMe,
  getMyFocusStats,
  getMyWallets,
  getUserSettings,
  issueConnectionToken,
  listMyFocusSessions,
  listMyItems,
  listMyLedger,
  listMySpaces,
  listOnlineFriends,
  purchaseWearable,
  registerPushSubscription,
  type ServiceConfig,
  submitFocusConfirmation,
  updateMe,
  updateMyLook,
  updateUserSettings,
} from "@xom/services";
import type { Request } from "express";
import {
  CLOCK,
  DB,
  EVENT_BUS,
  IDS,
  OBJECT_STORE,
  PRESENCE_STORE,
  SERVICE_CONFIG,
} from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

/** Controller của người đang đăng nhập: hồ sơ, danh sách xóm của tôi và cấp connection token để mở WebSocket tới world (spec/05 §8 nhóm me). */
@Controller()
export class MeController {
  private readonly logger = new Logger(MeController.name);

  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(PRESENCE_STORE) private presenceStore: PresenceStore,
  ) {}

  /** `GET /me`: hồ sơ của người đang đăng nhập. */
  @Get("me")
  async me(@AuthUserId() userId: string) {
    return contract("getMe").response(await getMe({ db: this.db }, userId));
  }

  /** `PATCH /me`: sửa một phần hồ sơ (tên hiển thị, handle, ảnh đại diện...). */
  @Patch("me")
  async update(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("updateMe").body(req.body);
    return contract("updateMe").response(
      await updateMe(
        {
          db: this.db,
          clock: this.clock,
          objectStore: this.objectStore,
          logger: { warn: (message, error) => this.logger.warn(message, { err: error }) },
        },
        userId,
        body,
      ),
    );
  }

  @Put("me/look")
  async updateLook(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("updateMyLook").body(req.body);
    return contract("updateMyLook").response(
      await updateMyLook(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        userId,
        body,
      ),
    );
  }

  /** `POST /me/photo-uploads`: xin URL có chữ ký để tải ảnh đại diện lên kho lưu trữ (spec/05 §8). */
  @Post("me/photo-uploads")
  @HttpCode(201)
  async photoUpload(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("createPhotoUpload").body(req.body);
    const out = await createPhotoUpload(
      { ids: this.ids, objectStore: this.objectStore, clock: this.clock },
      userId,
      body,
    );
    return contract("createPhotoUpload").response(out);
  }

  @Post("me/post-photo-uploads")
  @HttpCode(201)
  async postPhotoUpload(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("createPostPhotoUpload").body(req.body);
    return contract("createPostPhotoUpload").response(
      await createPostPhotoUpload(
        { ids: this.ids, objectStore: this.objectStore, clock: this.clock },
        userId,
        body,
      ),
    );
  }

  /** `GET /me/settings`: cài đặt tài khoản (đã trộn mặc định). */
  @Get("me/settings")
  async getSettings(@AuthUserId() userId: string) {
    return contract("getMySettings").response(await getUserSettings({ db: this.db }, userId));
  }

  /** `PATCH /me/settings`: sửa một phần cài đặt tài khoản (deep merge). */
  @Patch("me/settings")
  async updateSettings(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("updateMySettings").body(req.body);
    return contract("updateMySettings").response(
      await updateUserSettings(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        userId,
        body,
      ),
    );
  }

  /** `GET /me/spaces`: các xóm mà tôi là thành viên. */
  @Get("me/spaces")
  async mySpaces(@AuthUserId() userId: string) {
    const out = await listMySpaces(
      { db: this.db, clock: this.clock, presenceStore: this.presenceStore },
      userId,
    );
    return contract("listMySpaces").response(out);
  }

  @Get("me/wallets")
  async myWallets(@AuthUserId() userId: string) {
    return contract("getMyWallets").response(await getMyWallets({ db: this.db, clock: this.clock }, userId));
  }

  @Get("me/focus-sessions")
  async myFocusSessions(@Req() req: Request, @AuthUserId() userId: string) {
    const query = contract("listMyFocusSessions").query(req.query);
    return contract("listMyFocusSessions").response(
      await listMyFocusSessions({ db: this.db, config: this.serviceConfig }, userId, query),
    );
  }

  @Get("me/focus-stats")
  async myFocusStats(@Req() req: Request, @AuthUserId() userId: string) {
    const query = contract("getMyFocusStats").query(req.query);
    return contract("getMyFocusStats").response(
      await getMyFocusStats({ db: this.db, clock: this.clock }, userId, query),
    );
  }

  @Post("me/focus-confirmations")
  @HttpCode(204)
  async confirmFocus(@Req() req: Request, @AuthUserId() userId: string): Promise<void> {
    const body = contract("confirmFocus").body(req.body);
    await submitFocusConfirmation(
      { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
      userId,
      body,
    );
  }

  @Get("me/items")
  async myItems(@AuthUserId() userId: string) {
    return contract("listMyItems").response(await listMyItems({ db: this.db }, userId));
  }

  @Get("me/friends/online")
  async onlineFriends(@AuthUserId() userId: string) {
    return contract("listOnlineFriends").response(
      await listOnlineFriends({ db: this.db, presenceStore: this.presenceStore }, userId),
    );
  }

  @Get("me/ledger")
  async myLedger(@Req() req: Request, @AuthUserId() userId: string) {
    const query = contract("listMyLedger").query(req.query);
    return contract("listMyLedger").response(
      await listMyLedger({ db: this.db, config: this.serviceConfig }, userId, query),
    );
  }

  /** `POST /connection-tokens {spaceId}`: cấp `ConnectionToken` dùng một lần, ngắn hạn, để client mở WebSocket tới world cho xóm đó (spec/04 §2, spec/05 §2). */
  @Post("connection-tokens")
  @HttpCode(201)
  async connectionToken(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("createConnectionToken").body(req.body);
    return contract("createConnectionToken").response(
      await issueConnectionToken(
        { db: this.db, clock: this.clock, ids: this.ids, config: this.serviceConfig },
        userId,
        spaceId,
      ),
    );
  }

  @Post("push-subscriptions")
  @HttpCode(204)
  async createPushSubscription(@AuthUserId() userId: string, @Body() rawBody: unknown) {
    const body = contract("createPushSubscription").body(rawBody);
    await registerPushSubscription({ db: this.db }, userId, body);
  }

  @Delete("push-subscriptions")
  @HttpCode(204)
  async removePushSubscription(@AuthUserId() userId: string, @Query() rawQuery: Record<string, string>) {
    const query = contract("deletePushSubscription").query(rawQuery);
    await deletePushSubscription({ db: this.db }, userId, query.endpoint);
  }

  @Post("me/purchases")
  @HttpCode(201)
  async purchase(@Req() req: Request, @AuthUserId() userId: string) {
    const { itemKey } = contract("createUserPurchase").body(req.body);
    const key = req.header("idempotency-key") ?? "";
    return contract("createUserPurchase").response(
      await purchaseWearable(
        { db: this.db, eventBus: this.eventBus },
        { userId, itemKey, idempotencyKey: `createUserPurchase:${userId}:${key}` },
      ),
    );
  }
}
