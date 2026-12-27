export type PanelId =
  | "chat"
  | "people"
  | "cabinet"
  | "calendar"
  | "recordings"
  | "shop"
  | "storage"
  | "fund"
  | "wallet"
  | "votes";

export const PANEL_TITLES: Record<PanelId, string> = {
  chat: "Chat",
  people: "Người",
  recordings: "Bản ghi",
  cabinet: "Tủ tài liệu",
  calendar: "Lịch",
  shop: "Cửa hàng",
  storage: "Kho đồ",
  fund: "Quỹ xóm",
  wallet: "Ví",
  votes: "Bình chọn",
};

export function nextPanel(current: PanelId | null, requested: PanelId): PanelId | null {
  return current === requested ? null : requested;
}

export function countsAsUnread(chatOpen: boolean, senderId: string, selfUserId: string): boolean {
  return !chatOpen && senderId !== selfUserId;
}

export function countUnreadChatMessage(
  current: number,
  chatOpen: boolean,
  senderId: string,
  selfUserId: string,
): number {
  return current + (countsAsUnread(chatOpen, senderId, selfUserId) ? 1 : 0);
}
