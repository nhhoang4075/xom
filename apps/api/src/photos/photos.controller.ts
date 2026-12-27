import { Controller, Get, Inject, Req, Res } from "@nestjs/common";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Db } from "@xom/db";
import { Id } from "@xom/protocol";
import { notFound, parsePostPhotoKey, requireReadablePostPhoto } from "@xom/services";
import type { Request, Response } from "express";
import { DB, OBJECT_STORE } from "#src/config/tokens.ts";
import { AuthUserId } from "#src/shared/auth.guard.ts";
import { contract } from "#src/shared/contract.ts";

const USER_PHOTO_KEY = /^users\/([^/]+)\/photo\/([^/]+)\.(webp|jpg)$/;
const SPACE_PHOTO_KEY = /^spaces\/([^/]+)\/photo\/([^/]+)\.(webp|jpg)$/;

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

function spacePhotoContentType(key: string): "image/webp" | "image/jpeg" | null {
  const match = SPACE_PHOTO_KEY.exec(key);
  if (!match) return null;
  const [, spaceId, photoId, extension] = match;
  if (!spaceId || !photoId || !extension || !isUuidV7(spaceId) || !isUuidV7(photoId)) return null;
  return extension === "webp" ? "image/webp" : "image/jpeg";
}

function wildcardKey(req: Request): string {
  const rawKey = (req.params as unknown as Record<string, string | string[]>).key;
  return Array.isArray(rawKey) ? rawKey.join("/") : (rawKey ?? "");
}

@Controller()
export class PhotosController {
  constructor(
    @Inject(OBJECT_STORE) private objectStore: ObjectStore,
    @Inject(DB) private db: Db,
  ) {}

  @Get("post-photo-urls/*key")
  async getPostPhotoUrl(@Req() req: Request, @AuthUserId() viewerId: string | null) {
    const { key } = contract("getPostPhotoUrl").params({ key: wildcardKey(req) });
    const postPhoto = parsePostPhotoKey(key);
    if (!postPhoto) throw notFound();
    await requireReadablePostPhoto({ db: this.db }, viewerId, key);
    const signed = await this.objectStore.presignGet(key, {
      contentType: postPhoto.contentType,
      contentDisposition: "inline",
      ttlSeconds: 3600,
    });
    return contract("getPostPhotoUrl").response({ url: signed.url });
  }

  @Get("photos/*key")
  async getPhoto(
    @Req() req: Request,
    @Res() res: Response,
    @AuthUserId() viewerId: string | null,
  ): Promise<void> {
    const { key: validKey } = contract("getPhoto").params({ key: wildcardKey(req) });
    const postPhoto = parsePostPhotoKey(validKey);
    const contentType =
      postPhoto?.contentType ?? profilePhotoContentType(validKey) ?? spacePhotoContentType(validKey);
    if (!contentType) throw notFound();
    if (postPhoto) await requireReadablePostPhoto({ db: this.db }, viewerId, validKey);

    const signed = await this.objectStore.presignGet(validKey, {
      contentType,
      contentDisposition: "inline",
      ttlSeconds: 3600,
    });
    res.setHeader("Cache-Control", `${postPhoto ? "private" : "public"}, max-age=1800`);
    res.redirect(302, signed.url);
  }
}
