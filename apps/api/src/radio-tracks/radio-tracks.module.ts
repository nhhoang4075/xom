import { Module } from "@nestjs/common";
import { RadioTracksController } from "#src/radio-tracks/radio-tracks.controller.ts";

@Module({ controllers: [RadioTracksController] })
export class RadioTracksModule {}
