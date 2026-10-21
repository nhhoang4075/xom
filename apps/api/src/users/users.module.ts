import { Module } from "@nestjs/common";
import { UsersController } from "#src/users/users.controller.ts";

/** Module tính năng `users`: controller (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [UsersController] })
export class UsersModule {}
