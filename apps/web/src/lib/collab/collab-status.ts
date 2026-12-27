import type { CollabDoc } from "@xom/protocol";

export type CollabRefusal = "forbidden" | "doc_not_found" | "unauthenticated";

export interface CollabStatus {
  connected: boolean;
  synced: boolean;
  everSynced: boolean;
  unsyncedChanges: number;
  readOnly: boolean;
  refusal: CollabRefusal | null;
}

export type SaveState = "syncing" | "saved" | "offline";

export const INITIAL_COLLAB_STATUS: CollabStatus = {
  connected: false,
  synced: false,
  everSynced: false,
  unsyncedChanges: 0,
  readOnly: false,
  refusal: null,
};

export function saveState(status: CollabStatus): SaveState {
  if (!status.connected) return status.everSynced ? "offline" : "syncing";
  return status.synced && status.unsyncedChanges === 0 ? "saved" : "syncing";
}

export const SAVE_LABELS: Record<SaveState, string> = {
  syncing: "Đang đồng bộ…",
  saved: "Đã lưu",
  offline: "Đang làm ngoại tuyến, sẽ đồng bộ khi có mạng",
};

const SIGNED_OUT = "Phiên đăng nhập đã hết hạn";

export const REFUSAL_LABELS: Record<CollabDoc["kind"], Record<CollabRefusal, string>> = {
  board: {
    forbidden: "Bạn không có quyền xem bảng này",
    doc_not_found: "Không tìm thấy bảng trắng này",
    unauthenticated: SIGNED_OUT,
  },
  note: {
    forbidden: "Bạn không có quyền xem ghi chú này",
    doc_not_found: "Không tìm thấy ghi chú này",
    unauthenticated: SIGNED_OUT,
  },
};
