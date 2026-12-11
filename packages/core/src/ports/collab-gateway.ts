export interface CollabGateway {
  openUsers(spaceId: string, boardPageId: string): Promise<string[]>;
  copyBoardDocument(input: {
    spaceId: string;
    fromBoardPageId: string;
    toBoardPageId: string;
  }): Promise<void>;
  deleteBoardDocument(input: { spaceId: string; boardPageId: string }): Promise<void>;
}
