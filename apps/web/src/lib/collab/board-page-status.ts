import type { BoardPage } from "@xom/protocol";

export type PageStatus =
  | { kind: "here" }
  | { kind: "busy"; board: string | null }
  | { kind: "attached"; board: string }
  | { kind: "free" };

export function pageStatus(page: BoardPage, itemId: string): PageStatus {
  if (page.shownOn?.spaceItemId === itemId) return { kind: "here" };
  if (page.inUse) return { kind: "busy", board: page.shownOn?.title ?? null };
  if (page.shownOn) return { kind: "attached", board: page.shownOn.title };
  return { kind: "free" };
}

export function canShowHere(status: PageStatus): boolean {
  return status.kind === "attached" || status.kind === "free";
}

export function isInUse(status: PageStatus): boolean {
  return status.kind === "here" || status.kind === "busy";
}

export function statusLabel(status: PageStatus): string {
  switch (status.kind) {
    case "here":
      return "Đang dùng ở bảng này";
    case "busy":
      return status.board ? `Đang dùng ở ${status.board}` : "Đang có người mở";
    case "attached":
      return `Đang gắn ở ${status.board}`;
    case "free":
      return "Không gắn";
  }
}

export function currentPage(pages: readonly BoardPage[] | null, itemId: string): BoardPage | null {
  return pages?.find((page) => page.shownOn?.spaceItemId === itemId) ?? null;
}
