export type PanelId = "chat" | "people";

export const PANEL_TITLES: Record<PanelId, string> = {
  chat: "Chat",
  people: "Thành viên",
};

export function nextPanel(current: PanelId | null, requested: PanelId): PanelId | null {
  return current === requested ? null : requested;
}

export function countsAsUnread(chatOpen: boolean, senderId: string, selfUserId: string): boolean {
  return !chatOpen && senderId !== selfUserId;
}
