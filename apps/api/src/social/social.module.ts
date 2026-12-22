import { Module } from "@nestjs/common";
import { CommentsController } from "#src/social/comments.controller.ts";
import { PostsController } from "#src/social/posts.controller.ts";
import { ReactionsController } from "#src/social/reactions.controller.ts";

@Module({ controllers: [CommentsController, PostsController, ReactionsController] })
export class SocialModule {}
