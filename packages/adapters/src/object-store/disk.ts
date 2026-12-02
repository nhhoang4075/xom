import { createHmac, timingSafeEqual } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Clock } from "@xom/core/ports/clock";
import type { ObjectMeta, ObjectStore } from "@xom/core/ports/object-store";

export interface DiskObjectStoreOptions {
  baseDir: string;
  apiOrigin: string;
  secret: string;
  clock: Clock;
}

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
        } catch {}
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

  saveObject(key: string, data: Buffer, contentType?: string): void {
    const filePath = this.resolvePath(key);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, data);

    if (contentType) {
      fs.writeFileSync(`${filePath}.meta`, JSON.stringify({ contentType }), "utf8");
    }
  }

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
        } catch {}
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
