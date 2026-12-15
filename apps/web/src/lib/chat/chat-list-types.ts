export type ChatListMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderPhotoKey?: string | null;
  text: string;
  fileIds?: readonly string[] | undefined;
  chatImageIds?: readonly string[] | undefined;
  sentAt: number | null;
  deleted?: boolean;
  mentionNames?: readonly string[];
  mentionAll?: boolean;
  canDelete?: boolean;
  sendStatus?: {
    kind: "sending" | "failed";
    errorText?: string;
    onRetry?: () => void;
  };
};

export type MentionCandidate = {
  userId: string;
  displayName: string;
  photoKey?: string | null;
};
