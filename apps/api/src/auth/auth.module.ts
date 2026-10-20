import { Module } from "@nestjs/common";
import { AuthController } from "#src/auth/auth.controller.ts";
import { Session } from "#src/shared/session.ts";

/** Module tính năng `auth`: controller và {@link Session} (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [AuthController], providers: [Session] })
export class AuthModule {}
