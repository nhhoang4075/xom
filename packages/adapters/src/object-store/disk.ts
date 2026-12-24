import { createHmac, timingSafeEqual } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Clock } from "@xom/core/ports/clock";
import type {
  ObjectMeta,
  ObjectStore,
  PutObjectOptions,
  SignedGet,
  SignedGetOptions,
} from "@xom/core/ports/object-store";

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
    key.endsWith("/") ||
    key.includes("//") ||
    key.includes("\\") ||
    !/^[a-zA-Z0-9_\-/]+(\.[a-zA-Z0-9]+)?$/.test(key)
  ) {
    throw new Error(`Invalid object key: "${key}"`);
  }
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function sameSignature(expected: string, actual: string): boolean {
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
  } catch {
    return false;
  }
}

const SIGNED_GET_PREFIX =
  /^(?:spaces\/[^/]+\/(?:files|radio|recordings)|users\/[^/]+\/posts|radio-staging|radio-discs)\//i;

export function needsSignedGet(key: string): boolean {
  return SIGNED_GET_PREFIX.test(key);
}

function getPayload(
  key: string,
  contentType: string,
  contentDisposition: string,
  expiresAtMs: number,
): string {
  return JSON.stringify(["GET", key, contentType, contentDisposition, expiresAtMs]);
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

  async presignGet(key: string, options: SignedGetOptions): Promise<SignedGet> {
    assertSafeKey(key);
    const expiresAtMs = this.clock.now().getTime() + options.ttlSeconds * 1000;
    const sig = sign(
      this.secret,
      getPayload(key, options.contentType, options.contentDisposition, expiresAtMs),
    );
    const query = new URLSearchParams({
      expires: String(expiresAtMs),
      type: options.contentType,
      disposition: options.contentDisposition,
      sig,
    });
    return { url: `${this.apiOrigin}/dev/objects/${key}?${query}`, expiresAt: new Date(expiresAtMs) };
  }

  verifyGetSignature(
    key: string,
    contentType: string,
    contentDisposition: string,
    expiresAtMs: number,
    sig: string,
  ): boolean {
    if (!Number.isFinite(expiresAtMs) || this.clock.now().getTime() > expiresAtMs) return false;
    return sameSignature(
      sign(this.secret, getPayload(key, contentType, contentDisposition, expiresAtMs)),
      sig,
    );
  }

  async readHead(key: string, maxBytes: number): Promise<Uint8Array | null> {
    if (!Number.isInteger(maxBytes) || maxBytes <= 0) throw new Error(`Invalid maxBytes: ${maxBytes}`);
    let filePath: string;
    try {
      filePath = this.resolvePath(key);
    } catch {
      return null;
    }
    let fd: number;
    try {
      fd = fs.openSync(filePath, "r");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
    try {
      if (!fs.fstatSync(fd).isFile()) return null;
      const buffer = Buffer.alloc(maxBytes);
      const read = fs.readSync(fd, buffer, 0, maxBytes, 0);
      return new Uint8Array(buffer.subarray(0, read));
    } finally {
      fs.closeSync(fd);
    }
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

  async put(key: string, body: Uint8Array, options: PutObjectOptions): Promise<void> {
    this.saveObject(key, Buffer.from(body), options.contentType);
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
    return sameSignature(sign(this.secret, payload), sig);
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
