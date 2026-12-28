import { Module } from "@nestjs/common";
import { CommentsController } from "#src/social/comments.controller.ts";
import { PostsController } from "#src/social/posts.controller.ts";
import { ReactionsController } from "#src/social/reactions.controller.ts";
import { RecapsController } from "#src/social/recaps.controller.ts";
import { SearchController } from "#src/social/search.controller.ts";

@Module({
  controllers: [CommentsController, PostsController, ReactionsController, RecapsController, SearchController],
})
export class SocialModule {}
