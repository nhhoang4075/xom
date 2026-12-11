export const PAGE_LIMIT = 30;
export const NAME_LIMIT = 60;

export type BoardKey = "a" | "b";

export const BOARD_NAMES: Record<BoardKey, string> = { a: "Phòng họp A", b: "Phòng họp B" };

export interface DemoPage {
  id: string;
  name: string;
}

export interface DemoState {
  pages: DemoPage[];
  shown: Record<BoardKey, string | null>;
  elsewhereOpen: boolean;
  next: number;
}

export type PageStatus =
  | { kind: "here" }
  | { kind: "busy"; board: BoardKey }
  | { kind: "attached"; board: BoardKey }
  | { kind: "free" };

export type Outcome = { state: DemoState; message: string | null };

export function otherBoard(board: BoardKey): BoardKey {
  return board === "a" ? "b" : "a";
}

export function seedPages(): DemoState {
  return {
    pages: [
      { id: "p1", name: "Sơ đồ hệ thống" },
      { id: "p2", name: "Ý tưởng buổi họp" },
      { id: "p3", name: "Kế hoạch tuần" },
      { id: "p4", name: "Brainstorm đồ án" },
      { id: "p5", name: "Bản nháp" },
    ],
    shown: { a: "p1", b: "p2" },
    elsewhereOpen: false,
    next: 6,
  };
}

export function statusOf(state: DemoState, viewer: BoardKey, pageId: string): PageStatus {
  if (state.shown[viewer] === pageId) return { kind: "here" };
  const other = otherBoard(viewer);
  if (state.shown[other] === pageId) {
    return state.elsewhereOpen ? { kind: "busy", board: other } : { kind: "attached", board: other };
  }
  return { kind: "free" };
}

export function canShowHere(status: PageStatus): boolean {
  return status.kind === "attached" || status.kind === "free";
}

export function isInUse(status: PageStatus): boolean {
  return status.kind === "here" || status.kind === "busy";
}

function cleanName(name: string): string {
  return name.trim().slice(0, NAME_LIMIT);
}

function full(state: DemoState): Outcome | null {
  return state.pages.length >= PAGE_LIMIT
    ? { state, message: `Xóm đã đủ ${PAGE_LIMIT} trang. Hãy xoá bớt một trang hoặc dùng lại trang có sẵn.` }
    : null;
}

export function createPage(state: DemoState): Outcome {
  const blocked = full(state);
  if (blocked) return blocked;
  const page = { id: `p${state.next}`, name: `Trang mới ${state.next - 5}` };
  return { state: { ...state, pages: [...state.pages, page], next: state.next + 1 }, message: null };
}

export function renamePage(state: DemoState, pageId: string, name: string): Outcome {
  const next = cleanName(name);
  if (!next) return { state, message: "Tên trang không được để trống." };
  return {
    state: {
      ...state,
      pages: state.pages.map((page) => (page.id === pageId ? { ...page, name: next } : page)),
    },
    message: null,
  };
}

export function duplicatePage(state: DemoState, pageId: string): Outcome {
  const blocked = full(state);
  if (blocked) return blocked;
  const source = state.pages.find((page) => page.id === pageId);
  if (!source) return { state, message: "Không tìm thấy trang." };
  const copy = { id: `p${state.next}`, name: cleanName(`${source.name} (bản sao)`) };
  return { state: { ...state, pages: [...state.pages, copy], next: state.next + 1 }, message: null };
}

export function deletePage(state: DemoState, viewer: BoardKey, pageId: string): Outcome {
  const status = statusOf(state, viewer, pageId);
  if (isInUse(status)) {
    return { state, message: "Trang đang có người mở nên chưa xoá được. Đợi mọi người đóng trang trước." };
  }
  const shown = { ...state.shown };
  for (const board of ["a", "b"] as const) if (shown[board] === pageId) shown[board] = null;
  return {
    state: { ...state, pages: state.pages.filter((page) => page.id !== pageId), shown },
    message: null,
  };
}

export function showHere(state: DemoState, viewer: BoardKey, pageId: string): Outcome {
  const status = statusOf(state, viewer, pageId);
  if (status.kind === "busy") {
    return {
      state,
      message: `Trang đang có người mở ở ${BOARD_NAMES[status.board]}. Bạn chỉ có thể Tạo bản sao.`,
    };
  }
  if (status.kind === "here") return { state, message: null };
  const shown = { ...state.shown, [viewer]: pageId };
  if (status.kind === "attached") shown[status.board] = null;
  return { state: { ...state, shown }, message: null };
}

export function statusLabel(status: PageStatus): string {
  switch (status.kind) {
    case "here":
      return "Đang dùng ở bảng này";
    case "busy":
      return `Đang dùng ở ${BOARD_NAMES[status.board]}`;
    case "attached":
      return `Đang gắn ở ${BOARD_NAMES[status.board]}`;
    case "free":
      return "Không gắn";
  }
}
