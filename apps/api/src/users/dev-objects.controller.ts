import { Controller, Get, Inject, Put, Req, Res, VERSION_NEUTRAL, Version } from "@nestjs/common";
import { type DiskObjectStore, needsSignedGet } from "@xom/adapters";
import type { ObjectStore } from "@xom/core/ports/object-store";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import { OBJECT_STORE } from "#src/config/tokens.ts";

@Controller("dev/objects")
export class DevObjectsController {
  constructor(@Inject(OBJECT_STORE) private objectStore: ObjectStore) {}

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

  @Get("*")
  @Version(VERSION_NEUTRAL)
  async getObject(@Req() req: Request, @Res() res: Response) {
    const key =
      (req.params as Record<string, string>)[0] || req.path.replace(/^\/(?:v1\/)?dev\/objects\//, "");
    const diskStore = this.objectStore as DiskObjectStore;
    if (typeof diskStore.getObject !== "function") {
      throw new AppError("not_found", "Không tìm thấy file.");
    }

    let contentType: string | null = null;
    let contentDisposition: string | null = null;
    if (needsSignedGet(key)) {
      const { expires, type, disposition, sig } = req.query;
      if (
        typeof expires !== "string" ||
        typeof type !== "string" ||
        typeof disposition !== "string" ||
        typeof sig !== "string" ||
        typeof diskStore.verifyGetSignature !== "function" ||
        !diskStore.verifyGetSignature(key, type, disposition, Number(expires), sig)
      ) {
        throw new AppError("forbidden", "Liên kết tải file không hợp lệ hoặc đã hết hạn.");
      }
      contentType = type;
      contentDisposition = disposition;
    }

    const obj = diskStore.getObject(key);
    if (!obj) {
      throw new AppError("not_found", "Không tìm thấy file.");
    }

    res.setHeader("Content-Type", contentType ?? obj.contentType);
    if (contentDisposition) res.setHeader("Content-Disposition", contentDisposition);
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (contentType === "audio/mpeg" || contentType === "audio/mp4") {
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "private, no-store");
      const size = obj.data.length;
      const ranges = req.range(size);
      if (ranges === -1) {
        res.setHeader("Content-Range", `bytes */${size}`);
        res.status(416).end();
        return;
      }
      if (Array.isArray(ranges) && ranges.type === "bytes" && ranges.length === 1 && ranges[0]) {
        const { start, end } = ranges[0];
        res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
        res.status(206).send(obj.data.subarray(start, end + 1));
        return;
      }
    }
    res.setHeader("Content-Length", obj.data.length);
    res.send(obj.data);
  }
}
