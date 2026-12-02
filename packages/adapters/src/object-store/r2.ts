import type { ObjectMeta, ObjectStore } from "@xom/core/ports/object-store";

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
