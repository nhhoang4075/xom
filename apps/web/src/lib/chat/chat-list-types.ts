export type ChatListMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderPhotoKey?: string | null;
  text: string;
  sentAt: number | null;
  deleted?: boolean;
  mentionNames?: readonly string[];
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
