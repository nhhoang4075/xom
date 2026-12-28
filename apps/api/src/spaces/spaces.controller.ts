import { Controller, Delete, Get, HttpCode, Inject, Logger, Patch, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { Db } from "@xom/db";
import {
  acceptInvite,
  createInvite,
  createSpace,
  createSpacePhotoUpload,
  getMemberSettings,
  getSpace,
  joinSpace,
  listInvites,
  listMembers,
  listSpaces,
  listTableTennisStandings,
  listTemplates,
  listZones,
  previewInvite,
  removeMember,
  renameZone,
  revokeInvite,
  type ServiceConfig,
  updateMemberRole,
  updateMemberSettings,
  updateSpace,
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

/** Controller xóm: tạo xóm, xem xóm, quản lý thành viên và lời mời (spec/05 §8 nhóm spaces, members). */
@Controller()
export class SpacesController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(PRESENCE_STORE) private presenceStore: PresenceStore,
  ) {}

  private readonly logger = new Logger(SpacesController.name);

  @Get("templates")
  templates() {
    return contract("listTemplates").response(listTemplates());
  }

  @Get("spaces")
  async discover(@Req() req: Request, @AuthUserId() viewer: string | null) {
    const query = contract("listSpaces").query(req.query);
    return contract("listSpaces").response(
      await listSpaces(
        { db: this.db, config: this.serviceConfig, clock: this.clock, presenceStore: this.presenceStore },
        viewer,
        query,
      ),
    );
  }

  @Get("spaces/:spaceId/table-tennis/standings")
  async tableTennisStandings(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("listTableTennisStandings").params(req.params);
    return contract("listTableTennisStandings").response(
      await listTableTennisStandings({ db: this.db }, userId, spaceId),
    );
  }

  @Post("spaces/:spaceId/members")
  @HttpCode(201)
  async join(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("joinSpace").params(req.params);
    return contract("joinSpace").response(
      await joinSpace(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        actor,
        spaceId,
      ),
    );
  }

  @Get("spaces/:spaceId/zones")
  async zones(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listZones").params(req.params);
    return contract("listZones").response(await listZones({ db: this.db }, actor, spaceId));
  }

  /** `POST /spaces`: tạo xóm mới, người tạo thành chủ xóm (`owner`). Yêu cầu Idempotency-Key xử lý qua IdempotencyInterceptor (spec/05 §5). */
  @Post("spaces")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() userId: string) {
    const body = contract("createSpace").body(req.body);
    return contract("createSpace").response(
      await createSpace(
        { db: this.db, ids: this.ids, config: this.serviceConfig, clock: this.clock },
        userId,
        body,
      ),
    );
  }

  /** `GET /spaces/:spaceId`: thông tin xóm; xác thực tuỳ chọn, mức xem phụ thuộc `visibility` và người xem. */
  @Get("spaces/:spaceId")
  async get(@Req() req: Request, @AuthUserId() viewer: string | null) {
    const { spaceId } = contract("getSpace").params(req.params);
    return contract("getSpace").response(
      await getSpace({ db: this.db, clock: this.clock, presenceStore: this.presenceStore }, spaceId, viewer),
    );
  }

  @Patch("spaces/:spaceId")
  async update(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("updateSpace").params(req.params);
    const body = contract("updateSpace").body(req.body ?? {});
    return contract("updateSpace").response(
      await updateSpace(
        {
          presenceStore: this.presenceStore,
          db: this.db,
          clock: this.clock,
          ids: this.ids,
          eventBus: this.eventBus,
          objectStore: this.objectStore,
          logger: { warn: (message, error) => this.logger.warn(message, { err: error }) },
        },
        actor,
        spaceId,
        body,
      ),
    );
  }

  @Post("spaces/:spaceId/photo-uploads")
  @HttpCode(201)
  async photoUpload(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("createSpacePhotoUpload").params(req.params);
    const body = contract("createSpacePhotoUpload").body(req.body);
    return contract("createSpacePhotoUpload").response(
      await createSpacePhotoUpload(
        { db: this.db, clock: this.clock, ids: this.ids, objectStore: this.objectStore },
        actor,
        spaceId,
        body,
      ),
    );
  }

  @Patch("spaces/:spaceId/zones/:zoneId")
  async updateZone(@Req() req: Request, @AuthUserId() actor: string) {
    const p = contract("updateZone").params(req.params);
    const body = contract("updateZone").body(req.body ?? {});
    return contract("updateZone").response(
      await renameZone(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        actor,
        p.spaceId,
        p.zoneId,
        body,
      ),
    );
  }

  // ---------- members ----------

  /** `GET /spaces/:spaceId/members`: danh sách thành viên, lọc theo `role`, phân trang bằng cursor. */
  @Get("spaces/:spaceId/members")
  async members(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("listMembers").params(req.params);
    const q = contract("listMembers").query(req.query);
    const out = await listMembers({ db: this.db, config: this.serviceConfig }, userId, spaceId, q);
    return contract("listMembers").response(out);
  }

  /** `GET /spaces/:spaceId/members/me/settings`: cài đặt của tôi trong xóm (MemberSettings). */
  @Get("spaces/:spaceId/members/me/settings")
  async getMySettings(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("getMyMemberSettings").params(req.params);
    return contract("getMyMemberSettings").response(
      await getMemberSettings({ db: this.db }, spaceId, userId),
    );
  }

  /** `PATCH /spaces/:spaceId/members/me/settings`: sửa từng phần cài đặt của tôi trong xóm (tắt thông báo, ghim). */
  @Patch("spaces/:spaceId/members/me/settings")
  async updateMySettings(@Req() req: Request, @AuthUserId() userId: string) {
    const { spaceId } = contract("updateMyMemberSettings").params(req.params);
    const body = contract("updateMyMemberSettings").body(req.body ?? {});
    return contract("updateMyMemberSettings").response(
      await updateMemberSettings({ db: this.db, clock: this.clock }, spaceId, userId, body),
    );
  }

  /** `PATCH /spaces/:spaceId/members/:userId`: đổi vai trò (`admin`/`member`/`guest`) của một thành viên; `userId = me` nghĩa là chính mình. */
  @Patch("spaces/:spaceId/members/:userId")
  async updateMember(@Req() req: Request, @AuthUserId() actor: string) {
    const p = contract("updateMember").params(req.params);
    const { role } = contract("updateMember").body(req.body);
    const target = p.userId === "me" ? actor : p.userId;
    return contract("updateMember").response(
      await updateMemberRole({ db: this.db }, actor, p.spaceId, target, role),
    );
  }

  /** `DELETE /spaces/:spaceId/members/:userId`: mời một thành viên ra khỏi xóm hoặc tự rời (`userId = me`); trả 204. */
  @Delete("spaces/:spaceId/members/:userId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actor: string) {
    const p = contract("removeMember").params(req.params);
    const target = p.userId === "me" ? actor : p.userId;
    await removeMember(
      { db: this.db, eventBus: this.eventBus, ids: this.ids, clock: this.clock },
      actor,
      p.spaceId,
      target,
    );
  }

  // ---------- invites ----------

  /** `GET /spaces/:spaceId/invites`: danh sách lời mời của xóm (cần quyền quản lý). */
  @Get("spaces/:spaceId/invites")
  async invites(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("listInvites").params(req.params);
    return contract("listInvites").response(
      await listInvites({ db: this.db, clock: this.clock, config: this.serviceConfig }, actor, spaceId),
    );
  }

  /** `POST /spaces/:spaceId/invites`: tạo lời mời (link/mã) vào xóm. */
  @Post("spaces/:spaceId/invites")
  @HttpCode(201)
  async createInvite(@Req() req: Request, @AuthUserId() actor: string) {
    const { spaceId } = contract("createInvite").params(req.params);
    const body = contract("createInvite").body(req.body ?? {});
    return contract("createInvite").response(
      await createInvite(
        { db: this.db, ids: this.ids, clock: this.clock, config: this.serviceConfig },
        actor,
        spaceId,
        body,
      ),
    );
  }

  /** `DELETE /spaces/:spaceId/invites/:inviteId`: thu hồi một lời mời; trả 204. */
  @Delete("spaces/:spaceId/invites/:inviteId")
  @HttpCode(204)
  async revoke(@Req() req: Request, @AuthUserId() actor: string) {
    const p = contract("revokeInvite").params(req.params);
    await revokeInvite({ db: this.db, clock: this.clock }, actor, p.spaceId, p.inviteId);
  }

  /** `GET /invites/:code`: xem trước lời mời (tên xóm...) trước khi chấp nhận; không cần đăng nhập. */
  @Get("invites/:code")
  async preview(@Req() req: Request) {
    const { code } = contract("previewInvite").params(req.params);
    return contract("previewInvite").response(await previewInvite({ db: this.db, clock: this.clock }, code));
  }

  /** `POST /invites/:code/accept`: chấp nhận lời mời, người đăng nhập thành thành viên của xóm. */
  @Post("invites/:code/accept")
  @HttpCode(201)
  async accept(@Req() req: Request, @AuthUserId() actor: string) {
    const { code } = contract("acceptInvite").params(req.params);
    return contract("acceptInvite").response(
      await acceptInvite(
        { db: this.db, clock: this.clock, ids: this.ids, eventBus: this.eventBus },
        actor,
        code,
      ),
    );
  }
}
