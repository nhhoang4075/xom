import type { InteractableFunction } from "@xom/core/sim";

export const INTERACTABLE_LABELS: Record<InteractableFunction, string> = {
  whiteboard: "Bảng trắng",
  note_board: "Ghi chú",
  recorder: "Camera",
  cabinet: "Tủ tài liệu",
  shelf: "Kệ tài liệu",
  table_tennis: "Chơi bóng bàn",
  radio: "Radio",
};

export const WATCH_MATCH_LABEL = "Xem trận";

export function interactableLabel(
  fn: InteractableFunction,
  interactableKey: string,
  liveTables: ReadonlySet<string>,
) {
  return fn === "table_tennis" && liveTables.has(interactableKey)
    ? WATCH_MATCH_LABEL
    : INTERACTABLE_LABELS[fn];
}
