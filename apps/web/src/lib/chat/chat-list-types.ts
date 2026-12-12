export type ChatListMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderPhotoKey?: string | null;
  text: string;
  sentAt: number | null;
  deleted?: boolean;
};

export type MentionCandidate = {
  userId: string;
  displayName: string;
  photoKey?: string | null;
};
