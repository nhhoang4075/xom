export interface DocumentPreviewText {
  text: string;
  truncated: boolean;
}

export interface DocumentExtractor {
  extract(contentType: string, bytes: Uint8Array): Promise<DocumentPreviewText>;
}
