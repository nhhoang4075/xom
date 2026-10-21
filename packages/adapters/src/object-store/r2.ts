import type { ObjectMeta, ObjectStore } from "@xom/core/ports/object-store";

/**
 * Adapter Cloudflare R2 / S3 cho môi trường staging và production (chưa triển khai).
 * Bị từ chối ngay lúc khởi động (fail-closed) cho tới khi có cài đặt đầy đủ.
 */
export class R2ObjectStore implements ObjectStore {
  constructor() {
    throw new Error("R2ObjectStore is not implemented yet");
  }

  async presignPut(): Promise<{ url: string; headers: Record<string, string> }> {
    throw new Error("R2ObjectStore is not implemented yet");
  }

  async head(): Promise<ObjectMeta | null> {
    throw new Error("R2ObjectStore is not implemented yet");
  }

  async delete(): Promise<void> {
    throw new Error("R2ObjectStore is not implemented yet");
  }
}
