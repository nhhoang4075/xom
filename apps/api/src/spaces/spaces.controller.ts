import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import type {
  CreateInviteRequest,
  CreateSpaceRequest,
  Invite,
  InvitePreview,
  Member,
  Space,
} from "@xom/protocol";
import {
  AppError,
  acceptInvite,
  createInvite,
  createSpace,
  getSpace,
  listInvites,
  listMembers,
  previewInvite,
  removeMember,
  revokeInvite,
  type ServiceConfig,
  updateMemberRole,
} from "@xom/services";
import type { Request } from "express";
import type { z } from "zod";
import { CLOCK, DB, IDS, SERVICE_CONFIG, TOKEN_SIGNER } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";
import { Session } from "#src/shared/session.ts";

/** Controller xóm: tạo xóm, xem xóm, quản lý thành viên và lời mời (spec/05 §8 nhóm spaces, members). */
@Controller()
export class SpacesController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(TOKEN_SIGNER) private signer: TokenSigner,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(Session) private session: Session,
  ) {}

  /** `POST /spaces`: tạo xóm mới, người tạo thành chủ xóm (`owner`). Bắt buộc header `Idempotency-Key` (chưa phát lại response cũ, spec/05 §5). */
  @Post("spaces")
  @HttpCode(201)
  async create(@Req() req: Request) {
    const userId = await this.session.require(req);
    // TODO: replay stored responses for a repeated key (spec/05 §5); for now the key is only required
    if (!req.header("idempotency-key"))
      throw new AppError("idempotency_key_missing", "Thiếu header Idempotency-Key.");
    const body = contract("createSpace").body<z.output<typeof CreateSpaceRequest>>(req.body);
    return contract("createSpace").response<Space>(
      await createSpace({ db: this.db, ids: this.ids, config: this.serviceConfig }, userId, body),
    );
  }

  /** `GET /spaces/:spaceId`: thông tin xóm; xác thực tuỳ chọn, mức xem phụ thuộc `visibility` và người xem. */
  @Get("spaces/:spaceId")
  async get(@Req() req: Request) {
    const { spaceId } = contract("getSpace").params(req.params);
    const viewer = await this.session.optional(req);
    return contract("getSpace").response<Space>(await getSpace({ db: this.db }, spaceId as string, viewer));
  }

  // ---------- members ----------

  /** `GET /spaces/:spaceId/members`: danh sách thành viên, lọc theo `role`, phân trang bằng cursor. */
  @Get("spaces/:spaceId/members")
  async members(@Req() req: Request) {
    const userId = await this.session.require(req);
    const { spaceId } = contract("listMembers").params(req.params);
    const q = contract("listMembers").query<{ role?: Member["role"]; cursor?: string; limit: number }>(
      req.query,
    );
    const out = await listMembers({ db: this.db, signer: this.signer }, userId, spaceId as string, q);
    return contract("listMembers").response(out);
  }

  /** `PATCH /spaces/:spaceId/members/:userId`: đổi vai trò (`admin`/`member`/`guest`) của một thành viên; `userId = me` nghĩa là chính mình. */
  @Patch("spaces/:spaceId/members/:userId")
  async updateMember(@Req() req: Request) {
    const actor = await this.session.require(req);
    const p = contract("updateMember").params(req.params);
    const { role } = contract("updateMember").body<{ role: "admin" | "member" | "guest" }>(req.body);
    const target = p.userId === "me" ? actor : (p.userId as string);
    return contract("updateMember").response<Member>(
      await updateMemberRole({ db: this.db }, actor, p.spaceId as string, target, role),
    );
  }

  /** `DELETE /spaces/:spaceId/members/:userId`: mời một thành viên ra khỏi xóm hoặc tự rời (`userId = me`); trả 204. */
  @Delete("spaces/:spaceId/members/:userId")
  @HttpCode(204)
  async remove(@Req() req: Request) {
    const actor = await this.session.require(req);
    const p = contract("removeMember").params(req.params);
    const target = p.userId === "me" ? actor : (p.userId as string);
    await removeMember({ db: this.db }, actor, p.spaceId as string, target);
  }

  // ---------- invites ----------

  /** `GET /spaces/:spaceId/invites`: danh sách lời mời của xóm (cần quyền quản lý). */
  @Get("spaces/:spaceId/invites")
  async invites(@Req() req: Request) {
    const actor = await this.session.require(req);
    const { spaceId } = contract("listInvites").params(req.params);
    return contract("listInvites").response(
      await listInvites(
        { db: this.db, clock: this.clock, config: this.serviceConfig },
        actor,
        spaceId as string,
      ),
    );
  }

  /** `POST /spaces/:spaceId/invites`: tạo lời mời (link/mã) vào xóm. */
  @Post("spaces/:spaceId/invites")
  @HttpCode(201)
  async createInvite(@Req() req: Request) {
    const actor = await this.session.require(req);
    const { spaceId } = contract("createInvite").params(req.params);
    const body = contract("createInvite").body<z.output<typeof CreateInviteRequest>>(req.body ?? {});
    return contract("createInvite").response<Invite>(
      await createInvite(
        { db: this.db, ids: this.ids, clock: this.clock, config: this.serviceConfig },
        actor,
        spaceId as string,
        body,
      ),
    );
  }

  /** `DELETE /spaces/:spaceId/invites/:inviteId`: thu hồi một lời mời; trả 204. */
  @Delete("spaces/:spaceId/invites/:inviteId")
  @HttpCode(204)
  async revoke(@Req() req: Request) {
    const actor = await this.session.require(req);
    const p = contract("revokeInvite").params(req.params);
    await revokeInvite({ db: this.db, clock: this.clock }, actor, p.spaceId as string, p.inviteId as string);
  }

  /** `GET /invites/:code`: xem trước lời mời (tên xóm...) trước khi chấp nhận; không cần đăng nhập. */
  @Get("invites/:code")
  async preview(@Req() req: Request) {
    const { code } = contract("previewInvite").params(req.params);
    return contract("previewInvite").response<InvitePreview>(
      await previewInvite({ db: this.db, clock: this.clock }, code as string),
    );
  }

  /** `POST /invites/:code/accept`: chấp nhận lời mời, người đăng nhập thành thành viên của xóm. */
  @Post("invites/:code/accept")
  @HttpCode(201)
  async accept(@Req() req: Request) {
    const actor = await this.session.require(req);
    const { code } = contract("acceptInvite").params(req.params);
    return contract("acceptInvite").response<Member>(
      await acceptInvite({ db: this.db, clock: this.clock }, actor, code as string),
    );
  }
}
