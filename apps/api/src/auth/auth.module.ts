import { Module } from "@nestjs/common";
import { AuthController } from "#src/auth/auth.controller.ts";
import { JwksController } from "#src/auth/jwks.controller.ts";

/** Module tính năng `auth`: đăng nhập, refresh, đăng xuất và JWKS (các port lấy từ module toàn cục `PortsModule`). */
@Module({ controllers: [AuthController, JwksController] })
export class AuthModule {}
