import { Controller, Get, Inject, Put, Req, Res, VERSION_NEUTRAL, Version } from "@nestjs/common";
import type { DiskObjectStore } from "@xom/adapters";
import type { ObjectStore } from "@xom/core/ports/object-store";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import { OBJECT_STORE } from "#src/config/tokens.ts";

/**
 * Controller giả lập kho lưu trữ file cho môi trường dev/test (spec/06 §6).
 * CHỈ được đăng ký khi `APP_ENV !== "production"`.
 * Cung cấp:
 * - PUT /dev/objects/*: nhận file tải lên qua presigned URL có chữ ký HMAC.
 * - GET /dev/objects/*: đọc file công khai trên đĩa (ảnh đại diện).
 */
@Controller("dev/objects")
export class DevObjectsController {
  constructor(@Inject(OBJECT_STORE) private objectStore: ObjectStore) {}

  /** `PUT /dev/objects/*`: lưu file sau khi kiểm tra chữ ký HMAC và hạn dùng. */
  @Put("*")
  @Version(VERSION_NEUTRAL)
  async putObject(@Req() req: Request, @Res() res: Response) {
    const key =
      (req.params as Record<string, string>)[0] || req.path.replace(/^\/(?:v1\/)?dev\/objects\//, "");
    const { expires, maxBytes, sig } = req.query;

    if (!expires || !maxBytes || !sig) {
      throw new AppError("forbidden", "Chữ ký hoặc thông số tải lên không hợp lệ.");
    }

    const contentType = req.headers["content-type"];
    if (!contentType) {
      throw new AppError("bad_request", "Thiếu header Content-Type.");
    }

    const diskStore = this.objectStore as DiskObjectStore;
    if (typeof diskStore.verifyPutSignature !== "function" || typeof diskStore.saveObject !== "function") {
      throw new AppError("internal", "Object store không hỗ trợ lưu dev.");
    }

    const valid = diskStore.verifyPutSignature(
      key,
      contentType,
      Number(maxBytes),
      Number(expires),
      String(sig),
    );
    if (!valid) {
      throw new AppError("forbidden", "Chữ ký không hợp lệ hoặc đã hết hạn.");
    }

    let buffer: Buffer;
    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      buffer = req.body;
    } else {
      const chunks: Buffer[] = [];
      let size = 0;
      const limit = Number(maxBytes);
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > limit) {
          throw new AppError("file_too_large", "Dung lượng file vượt quá giới hạn.");
        }
        chunks.push(chunk as Buffer);
      }
      buffer = Buffer.concat(chunks);
    }

    if (buffer.length > Number(maxBytes)) {
      throw new AppError("file_too_large", "Dung lượng file vượt quá giới hạn.");
    }

    diskStore.saveObject(key, buffer, contentType);
    res.status(200).json({ ok: true });
  }

  /** `GET /dev/objects/*`: đọc file công khai từ đĩa. */
  @Get("*")
  @Version(VERSION_NEUTRAL)
  async getObject(@Req() req: Request, @Res() res: Response) {
    const key =
      (req.params as Record<string, string>)[0] || req.path.replace(/^\/(?:v1\/)?dev\/objects\//, "");
    const diskStore = this.objectStore as DiskObjectStore;
    if (typeof diskStore.getObject !== "function") {
      throw new AppError("not_found", "Không tìm thấy file.");
    }

    const obj = diskStore.getObject(key);
    if (!obj) {
      throw new AppError("not_found", "Không tìm thấy file.");
    }

    res.setHeader("Content-Type", obj.contentType);
    res.setHeader("Content-Length", obj.data.length);
    res.send(obj.data);
  }
}
