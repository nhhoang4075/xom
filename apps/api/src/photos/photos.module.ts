import { Module } from "@nestjs/common";
import { PhotosController } from "#src/photos/photos.controller.ts";

@Module({ controllers: [PhotosController] })
export class PhotosModule {}
