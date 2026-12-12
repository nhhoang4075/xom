import { Controller, Get, Inject, Req, Res } from "@nestjs/common";
import type { ObjectStore } from "@xom/core/ports/object-store";
import { Id } from "@xom/protocol";
import { notFound } from "@xom/services";
import type { Request, Response } from "express";
import { OBJECT_STORE } from "#src/config/tokens.ts";
import { contract } from "#src/shared/contract.ts";

const USER_PHOTO_KEY = /^users\/([^/]+)\/photo\/([^/]+)\.(webp|jpg)$/;
const SPACE_PHOTO_KEY = /^spaces\/([^/]+)\/photo\/([^/]+)\.webp$/;

function isUuidV7(value: string): boolean {
  return value === value.toLowerCase() && Id.safeParse(value).success;
}

export function profilePhotoContentType(key: string): "image/webp" | "image/jpeg" | null {
  const match = USER_PHOTO_KEY.exec(key);
  if (!match) return null;
  const [, userId, photoId, extension] = match;
  if (!userId || !photoId || !extension || !isUuidV7(userId) || !isUuidV7(photoId)) return null;
  return extension === "webp" ? "image/webp" : "image/jpeg";
}

function isSpacePhotoKey(key: string): boolean {
  const match = SPACE_PHOTO_KEY.exec(key);
  if (!match) return false;
  const [, spaceId, photoId] = match;
  return Boolean(spaceId && photoId && isUuidV7(spaceId) && isUuidV7(photoId));
}

@Controller()
export class PhotosController {
  constructor(@Inject(OBJECT_STORE) private objectStore: ObjectStore) {}

  @Get("photos/*key")
  async getPhoto(@Req() req: Request, @Res() res: Response): Promise<void> {
    const rawKey = (req.params as unknown as Record<string, string | string[]>).key;
    const key = Array.isArray(rawKey) ? rawKey.join("/") : (rawKey ?? "");
    const { key: validKey } = contract("getPhoto").params({ key });
    const contentType = profilePhotoContentType(validKey);
    if (isSpacePhotoKey(validKey)) {
      // TODO(spec/02 §2.3): serve space photos after image requests can prove membership of private spaces.
      throw notFound();
    }
    if (!contentType) throw notFound();

    const signed = await this.objectStore.presignGet(validKey, {
      contentType,
      contentDisposition: "inline",
      ttlSeconds: 3600,
    });
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.redirect(302, signed.url);
  }
}
