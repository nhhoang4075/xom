import { Module } from "@nestjs/common";
import { FilesController } from "#src/files/files.controller.ts";

@Module({ controllers: [FilesController] })
export class FilesModule {}
