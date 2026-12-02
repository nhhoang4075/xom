import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from "@nestjs/common";
import type { Db } from "@xom/db";
import {
  follow,
  getProfile,
  listFollowers,
  listFollowing,
  type ServiceConfig,
  unfollow,
} from "@xom/services";
import { DB, SERVICE_CONFIG } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

@Controller()
export class UsersController {
  constructor(
    @Inject(DB) private db: Db,
    @Inject(SERVICE_CONFIG) private serviceConfig: ServiceConfig,
  ) {}

  @Get("users/:handle")
  async profile(@AuthUserId() viewerUserId: string | null, @Param("handle") handle: string) {
    const { handle: validHandle } = contract("getProfile").params({ handle });
    return contract("getProfile").response(await getProfile({ db: this.db }, validHandle, viewerUserId));
  }

  @Get("users/:userId/followers")
  async followers(@Param("userId") userId: string, @Query() rawQuery: Record<string, string>) {
    const { userId: validUserId } = contract("listFollowers").params({ userId });
    const query = contract("listFollowers").query(rawQuery);
    return contract("listFollowers").response(
      await listFollowers({ db: this.db, config: this.serviceConfig }, validUserId, {
        cursor: query.cursor,
        limit: query.limit ?? 20,
      }),
    );
  }

  @Get("users/:userId/following")
  async following(@Param("userId") userId: string, @Query() rawQuery: Record<string, string>) {
    const { userId: validUserId } = contract("listFollowing").params({ userId });
    const query = contract("listFollowing").query(rawQuery);
    return contract("listFollowing").response(
      await listFollowing({ db: this.db, config: this.serviceConfig }, validUserId, {
        cursor: query.cursor,
        limit: query.limit ?? 20,
      }),
    );
  }

  @Post("follows")
  @HttpCode(204)
  async followTarget(@AuthUserId() followerId: string, @Body() rawBody: unknown) {
    const body = contract("follow").body(rawBody);
    await follow({ db: this.db }, followerId, body.targetKind, body.targetId);
  }

  @Delete("follows")
  @HttpCode(204)
  async unfollowTarget(@AuthUserId() followerId: string, @Query() rawQuery: Record<string, string>) {
    const query = contract("unfollow").query(rawQuery);
    await unfollow({ db: this.db }, followerId, query.targetKind, query.targetId);
  }
}
