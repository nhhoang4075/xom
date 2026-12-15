import { Module } from "@nestjs/common";
import { CommentsController } from "#src/social/comments.controller.ts";

@Module({ controllers: [CommentsController] })
export class SocialModule {}
