import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import {
  AppError,
  acceptInvite,
  type CreateInviteRequest,
  type CreateSpaceRequest,
  createInvite,
  createSpace,
  type Deps,
  getSpace,
  type Invite,
  type InvitePreview,
  listInvites,
  listMembers,
  type Member,
  previewInvite,
  removeMember,
  revokeInvite,
  type Space,
  updateMemberRole,
} from "@xom/services";
import type { Request } from "express";
import { contract } from "./contract.ts";
import { Session } from "./http.ts";
import { DEPS } from "./tokens.ts";

@Controller()
export class SpacesController {
  constructor(
    @Inject(DEPS) private deps: Deps,
    @Inject(Session) private session: Session,
  ) {}

  @Post("spaces")
  @HttpCode(201)
  async create(@Req() req: Request) {
    const userId = await this.session.require(req);
    // TODO: replay stored responses for a repeated key (spec/05 §5); for now the key is only required
    if (!req.header("idempotency-key"))
      throw new AppError("idempotency_key_missing", "Thiếu header Idempotency-Key.");
    const body = contract("createSpace").body<CreateSpaceRequest>(req.body);
    return contract("createSpace").response<Space>(await createSpace(this.deps, userId, body));
  }

  @Get("spaces/:spaceId")
  async get(@Req() req: Request) {
    const { spaceId } = contract("getSpace").params(req.params);
    const viewer = await this.session.optional(req);
    return contract("getSpace").response<Space>(await getSpace(this.deps, spaceId as string, viewer));
  }

  // ---------- members ----------

  @Get("spaces/:spaceId/members")
  async members(@Req() req: Request) {
    const userId = await this.session.require(req);
    const { spaceId } = contract("listMembers").params(req.params);
    const q = contract("listMembers").query<{ role?: Member["role"]; cursor?: string; limit: number }>(
      req.query,
    );
    const out = await listMembers(this.deps, userId, spaceId as string, q);
    return contract("listMembers").response(out);
  }

  @Patch("spaces/:spaceId/members/:userId")
  async updateMember(@Req() req: Request) {
    const actor = await this.session.require(req);
    const p = contract("updateMember").params(req.params);
    const { role } = contract("updateMember").body<{ role: "admin" | "member" | "guest" }>(req.body);
    const target = p.userId === "me" ? actor : (p.userId as string);
    return contract("updateMember").response<Member>(
      await updateMemberRole(this.deps, actor, p.spaceId as string, target, role),
    );
  }

  @Delete("spaces/:spaceId/members/:userId")
  @HttpCode(204)
  async remove(@Req() req: Request) {
    const actor = await this.session.require(req);
    const p = contract("removeMember").params(req.params);
    const target = p.userId === "me" ? actor : (p.userId as string);
    await removeMember(this.deps, actor, p.spaceId as string, target);
  }

  // ---------- invites ----------

  @Get("spaces/:spaceId/invites")
  async invites(@Req() req: Request) {
    const actor = await this.session.require(req);
    const { spaceId } = contract("listInvites").params(req.params);
    return contract("listInvites").response(await listInvites(this.deps, actor, spaceId as string));
  }

  @Post("spaces/:spaceId/invites")
  @HttpCode(201)
  async createInvite(@Req() req: Request) {
    const actor = await this.session.require(req);
    const { spaceId } = contract("createInvite").params(req.params);
    const body = contract("createInvite").body<CreateInviteRequest>(req.body ?? {});
    return contract("createInvite").response<Invite>(
      await createInvite(this.deps, actor, spaceId as string, body),
    );
  }

  @Delete("spaces/:spaceId/invites/:inviteId")
  @HttpCode(204)
  async revoke(@Req() req: Request) {
    const actor = await this.session.require(req);
    const p = contract("revokeInvite").params(req.params);
    await revokeInvite(this.deps, actor, p.spaceId as string, p.inviteId as string);
  }

  @Get("invites/:code")
  async preview(@Req() req: Request) {
    const { code } = contract("previewInvite").params(req.params);
    return contract("previewInvite").response<InvitePreview>(await previewInvite(this.deps, code as string));
  }

  @Post("invites/:code/accept")
  @HttpCode(201)
  async accept(@Req() req: Request) {
    const actor = await this.session.require(req);
    const { code } = contract("acceptInvite").params(req.params);
    return contract("acceptInvite").response<Member>(await acceptInvite(this.deps, actor, code as string));
  }
}
