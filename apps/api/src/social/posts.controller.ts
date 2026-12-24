import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req } from "@nestjs/common";
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Db } from "@xom/db";
import {
  createPost,
  deletePost,
  getPost,
  listFeed,
  listSpacePosts,
  listUserPosts,
  type ServiceConfig,
  updatePost,
} from "@xom/services";
import type { Request } from "express";
import { CLOCK, DB, EVENT_BUS, IDS, OBJECT_STORE, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class PostsController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(CLOCK) private clock: Clock,
    @Inject(IDS) private ids: IdGenerator,
    @Inject(EVENT_BUS) private eventBus: EventBus,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
  ) {}

  @Get("feed")
  async feed(@Req() req: Request, @AuthUserId() viewerId: string) {
    const query = contract("getFeed").query(req.query);
    return contract("getFeed").response(
      await listFeed({ db: this.db, config: this.serviceConfig }, viewerId, query),
    );
  }

  @Post("posts")
  @HttpCode(201)
  async create(@Req() req: Request, @AuthUserId() authorId: string) {
    const body = contract("createPost").body(req.body ?? {});
    return contract("createPost").response(
      await createPost(
        {
          db: this.db,
          clock: this.clock,
          ids: this.ids,
          eventBus: this.eventBus,
          objectStore: this.objectStore,
        },
        authorId,
        body,
      ),
    );
  }

  @Get("posts/:postId")
  async read(@Req() req: Request, @AuthUserId() viewerId: string | null) {
    const { postId } = contract("getPost").params(req.params);
    return contract("getPost").response(await getPost({ db: this.db }, viewerId, postId));
  }

  @Patch("posts/:postId")
  async update(@Req() req: Request, @AuthUserId() actorId: string) {
    const { postId } = contract("updatePost").params(req.params);
    const body = contract("updatePost").body(req.body ?? {});
    return contract("updatePost").response(
      await updatePost(
        { db: this.db, clock: this.clock, objectStore: this.objectStore },
        actorId,
        postId,
        body,
      ),
    );
  }

  @Delete("posts/:postId")
  @HttpCode(204)
  async remove(@Req() req: Request, @AuthUserId() actorId: string) {
    const { postId } = contract("deletePost").params(req.params);
    await deletePost({ db: this.db, clock: this.clock }, actorId, postId);
  }

  @Get("users/:userId/posts")
  async byUser(@Req() req: Request, @AuthUserId() viewerId: string | null) {
    const { userId } = contract("listUserPosts").params(req.params);
    const query = contract("listUserPosts").query(req.query);
    return contract("listUserPosts").response(
      await listUserPosts({ db: this.db, config: this.serviceConfig }, viewerId, userId, query),
    );
  }

  @Get("spaces/:spaceId/posts")
  async bySpace(@Req() req: Request, @AuthUserId() viewerId: string | null) {
    const { spaceId } = contract("listSpacePosts").params(req.params);
    const query = contract("listSpacePosts").query(req.query);
    return contract("listSpacePosts").response(
      await listSpacePosts({ db: this.db, config: this.serviceConfig }, viewerId, spaceId, query),
    );
  }
}
