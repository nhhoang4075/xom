import type { CollabGateway } from "@xom/core/ports/collab-gateway";

export class UnreachableCollabGateway implements CollabGateway {
  async openUsers(): Promise<string[]> {
    throw new Error("No internal channel to apps/collab is configured");
  }

  async copyBoardDocument(): Promise<void> {
    throw new Error("No internal channel to apps/collab is configured");
  }

  async deleteBoardDocument(): Promise<void> {
    throw new Error("No internal channel to apps/collab is configured");
  }
}
