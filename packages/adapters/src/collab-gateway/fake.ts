import type { CollabGateway } from "@xom/core/ports/collab-gateway";

export class FakeCollabGateway implements CollabGateway {
  reachable = true;
  readonly users = new Map<string, string[]>();
  readonly copies: { spaceId: string; fromBoardPageId: string; toBoardPageId: string }[] = [];
  readonly deleted: { spaceId: string; boardPageId: string }[] = [];
  asked = 0;

  setConnections(boardPageId: string, count: number): void {
    this.users.set(
      boardPageId,
      Array.from({ length: count }, (_, i) => `other-user-${i}`),
    );
  }

  setUsers(boardPageId: string, userIds: string[]): void {
    this.users.set(boardPageId, userIds);
  }

  async openUsers(_spaceId: string, boardPageId: string): Promise<string[]> {
    this.asked++;
    await Promise.resolve();
    if (!this.reachable) throw new Error("apps/collab cannot be reached");
    return [...(this.users.get(boardPageId) ?? [])];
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
