export interface CollabGateway {
  openConnections(spaceId: string, boardPageId: string): Promise<number>;
  copyBoardDocument(input: {
    spaceId: string;
    fromBoardPageId: string;
    toBoardPageId: string;
  }): Promise<void>;
}
