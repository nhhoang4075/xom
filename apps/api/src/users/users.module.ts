import { Module } from "@nestjs/common";
import { UsersController } from "#src/users/users.controller.ts";

@Module({ controllers: [UsersController] })
export class UsersModule {}
