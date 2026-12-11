import type { CollabGateway } from "@xom/core/ports/collab-gateway";

export class UnreachableCollabGateway implements CollabGateway {
  async openConnections(): Promise<number> {
    throw new Error("No internal channel to apps/collab is configured");
  }

  async copyBoardDocument(): Promise<void> {
    throw new Error("No internal channel to apps/collab is configured");
  }

  async deleteBoardDocument(): Promise<void> {
    throw new Error("No internal channel to apps/collab is configured");
  }
}
