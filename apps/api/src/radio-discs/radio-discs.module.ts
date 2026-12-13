import { Module } from "@nestjs/common";
import { RadioDiscsController } from "#src/radio-discs/radio-discs.controller.ts";

@Module({ controllers: [RadioDiscsController] })
export class RadioDiscsModule {}
