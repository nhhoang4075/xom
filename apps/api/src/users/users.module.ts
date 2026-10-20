import { Module } from "@nestjs/common";
import { Session } from "#src/shared/session.ts";
import { UsersController } from "#src/users/users.controller.ts";

/** Module tính năng `users`: controller và {@link Session} (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [UsersController], providers: [Session] })
export class UsersModule {}
