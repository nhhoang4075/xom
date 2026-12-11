export type BoardRefusal = "forbidden" | "doc_not_found" | "unauthenticated";

export interface BoardStatus {
  connected: boolean;
  synced: boolean;
  everSynced: boolean;
  unsyncedChanges: number;
  readOnly: boolean;
  refusal: BoardRefusal | null;
}

export type SaveState = "syncing" | "saved" | "offline";

export const INITIAL_BOARD_STATUS: BoardStatus = {
  connected: false,
  synced: false,
  everSynced: false,
  unsyncedChanges: 0,
  readOnly: false,
  refusal: null,
};

export function saveState(status: BoardStatus): SaveState {
  if (!status.connected) return status.everSynced ? "offline" : "syncing";
  return status.synced && status.unsyncedChanges === 0 ? "saved" : "syncing";
}

export const SAVE_LABELS: Record<SaveState, string> = {
  syncing: "Đang đồng bộ…",
  saved: "Đã lưu",
  offline: "Đang làm ngoại tuyến, sẽ đồng bộ khi có mạng",
};

export const REFUSAL_LABELS: Record<BoardRefusal, string> = {
  forbidden: "Bạn không có quyền xem bảng này",
  doc_not_found: "Không tìm thấy bảng trắng này",
  unauthenticated: "Phiên đăng nhập đã hết hạn",
};
