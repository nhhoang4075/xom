import { createHmac, timingSafeEqual } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Clock } from "@xom/core/ports/clock";
import type { ObjectMeta, ObjectStore } from "@xom/core/ports/object-store";

export interface DiskObjectStoreOptions {
  /** Thư mục gốc lưu trữ file trên đĩa (ví dụ: `.data/objects`). */
  baseDir: string;
  /** Origin của API (ví dụ: `http://localhost:3001`), dùng dựng URL cho route dev. */
  apiOrigin: string;
  /** Chuỗi bí mật dùng để ký và xác thực HMAC cho URL presigned. */
  secret: string;
  /** Nguồn thời gian từ port Clock. */
  clock: Clock;
}

/** Kiểm tra và chặn tấn công path traversal qua key. */
export function assertSafeKey(key: string): void {
  if (
    !key ||
    key.includes("..") ||
    key.startsWith("/") ||
    key.includes("\\") ||
    !/^[a-zA-Z0-9_\-/]+(\.[a-zA-Z0-9]+)?$/.test(key)
  ) {
    throw new Error(`Invalid object key: "${key}"`);
  }
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Adapter `DiskObjectStore` lưu file vào thư mục cục bộ cho môi trường dev và test (spec/06 §6).
 * Dùng kèm route dev `/dev/objects/*`.
 * Lưu kèm file `.meta` bên cạnh để giữ đúng `contentType` đã tải lên (không chỉ đoán từ đuôi file).
 */
export class DiskObjectStore implements ObjectStore {
  readonly baseDir: string;
  readonly apiOrigin: string;
  private readonly secret: string;
  private readonly clock: Clock;

  constructor(options: DiskObjectStoreOptions) {
    this.baseDir = path.resolve(options.baseDir);
    this.apiOrigin = options.apiOrigin.replace(/\/$/, "");
    this.secret = options.secret;
    this.clock = options.clock;
  }

  private resolvePath(key: string): string {
    assertSafeKey(key);
    const fullPath = path.resolve(this.baseDir, key);
    if (!fullPath.startsWith(this.baseDir)) {
      throw new Error(`Path traversal attempt: "${key}"`);
    }
    return fullPath;
  }

  async presignPut(
    key: string,
    contentType: string,
    maxBytes: number,
    ttlSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }> {
    assertSafeKey(key);
    const nowMs = this.clock.now().getTime();
    const expiresAtMs = nowMs + ttlSeconds * 1000;

    const payload = `PUT:${key}:${contentType}:${maxBytes}:${expiresAtMs}`;
    const sig = sign(this.secret, payload);

    // Route dev /dev/objects/* là absolute (không có tiền tố /v1)
    const url = `${this.apiOrigin}/dev/objects/${key}?expires=${expiresAtMs}&maxBytes=${maxBytes}&sig=${sig}`;

    return {
      url,
      headers: {
        "Content-Type": contentType,
      },
    };
  }

  async head(key: string): Promise<ObjectMeta | null> {
    try {
      const filePath = this.resolvePath(key);
      if (!fs.existsSync(filePath)) return null;
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return null;

      let contentType = key.endsWith(".webp")
        ? "image/webp"
        : key.endsWith(".jpg")
          ? "image/jpeg"
          : "application/octet-stream";

      const metaPath = `${filePath}.meta`;
      if (fs.existsSync(metaPath)) {
        try {
          const raw = fs.readFileSync(metaPath, "utf8");
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.contentType === "string") {
            contentType = parsed.contentType;
          }
        } catch {
          // Bỏ qua lỗi đọc meta, giữ content type mặc định
        }
      }

      return {
        sizeBytes: stat.size,
        contentType,
      };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      const filePath = this.resolvePath(key);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      const metaPath = `${filePath}.meta`;
      if (fs.existsSync(metaPath)) {
        fs.unlinkSync(metaPath);
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }

  /**
   * Xác thực chữ ký HMAC cho route dev PUT /dev/objects/*.
   * Trả về true nếu chữ ký hợp lệ và chưa hết hạn.
   */
  verifyPutSignature(
    key: string,
    contentType: string,
    maxBytes: number,
    expiresAtMs: number,
    sig: string,
  ): boolean {
    if (this.clock.now().getTime() > expiresAtMs) return false;
    const payload = `PUT:${key}:${contentType}:${maxBytes}:${expiresAtMs}`;
    const expected = sign(this.secret, payload);
    try {
      return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
    } catch {
      return false;
    }
  }

  /** Lưu nội dung file lên đĩa (dùng bởi route dev PUT). */
  saveObject(key: string, data: Buffer, contentType?: string): void {
    const filePath = this.resolvePath(key);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, data);

    if (contentType) {
      fs.writeFileSync(`${filePath}.meta`, JSON.stringify({ contentType }), "utf8");
    }
  }

  /** Đọc nội dung file từ đĩa (dùng bởi route dev GET). */
  getObject(key: string): { data: Buffer; contentType: string } | null {
    try {
      const filePath = this.resolvePath(key);
      if (!fs.existsSync(filePath)) return null;
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return null;

      let contentType = key.endsWith(".webp")
        ? "image/webp"
        : key.endsWith(".jpg")
          ? "image/jpeg"
          : "application/octet-stream";

      const metaPath = `${filePath}.meta`;
      if (fs.existsSync(metaPath)) {
        try {
          const raw = fs.readFileSync(metaPath, "utf8");
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.contentType === "string") {
            contentType = parsed.contentType;
          }
        } catch {
          // Bỏ qua lỗi đọc meta
        }
      }

      return {
        data: fs.readFileSync(filePath),
        contentType,
      };
    } catch {
      return null;
    }
  }
}
