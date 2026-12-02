import { Module } from "@nestjs/common";
import { AuthController } from "#src/auth/auth.controller.ts";
import { JwksController } from "#src/auth/jwks.controller.ts";

@Module({ controllers: [AuthController, JwksController] })
export class AuthModule {}
