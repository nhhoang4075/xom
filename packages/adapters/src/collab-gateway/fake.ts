import type { CollabGateway } from "@xom/core/ports/collab-gateway";

export class FakeCollabGateway implements CollabGateway {
  reachable = true;
  readonly connections = new Map<string, number>();
  readonly copies: { spaceId: string; fromBoardPageId: string; toBoardPageId: string }[] = [];
  readonly deleted: { spaceId: string; boardPageId: string }[] = [];
  asked = 0;

  setConnections(boardPageId: string, count: number): void {
    this.connections.set(boardPageId, count);
  }

  async openConnections(_spaceId: string, boardPageId: string): Promise<number> {
    this.asked++;
    await Promise.resolve();
    if (!this.reachable) throw new Error("apps/collab cannot be reached");
    return this.connections.get(boardPageId) ?? 0;
  }

  async copyBoardDocument(input: {
    spaceId: string;
    fromBoardPageId: string;
    toBoardPageId: string;
  }): Promise<void> {
    await Promise.resolve();
    if (!this.reachable) throw new Error("apps/collab cannot be reached");
    this.copies.push(input);
  }

  async deleteBoardDocument(input: { spaceId: string; boardPageId: string }): Promise<void> {
    await Promise.resolve();
    if (!this.reachable) throw new Error("apps/collab cannot be reached");
    this.deleted.push(input);
  }
}
