/**
 * Các hàm thuần hỗ trợ điều khiển bản đồ và phím tắt (spec/10-ui.md §7.1).
 * Tách độc lập để kiểm thử và dùng lại giữa các component.
 */

/**
 * Kiểm tra xem phím di chuyển có được nhận hay không (spec/10-ui.md §7.1).
 * Phím một ký tự (WASD, phím mũi tên) chỉ có tác dụng khi bản đồ đang được focus
 * (document.activeElement === canvasElement) và người dùng không đang gõ chữ.
 */
export function canMove(
  activeElement: Element | null | undefined,
  canvasElement: HTMLCanvasElement | null | undefined,
): boolean {
  if (!activeElement || !canvasElement) return false;
  const el = activeElement as unknown as { tagName?: string; isContentEditable?: boolean };
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) {
    return false;
  }
  return activeElement === canvasElement;
}

/**
 * Xử lý phím tắt chấp nhận (Alt+Y) hoặc từ chối (Alt+N) xin vào phòng.
 * Tuân thủ spec/10-ui.md §7.1 và quyết định của chủ dự án (22/10/2026):
 * Nhận diện theo `event.code` ("KeyY", "KeyN") để tránh lỗi ký tự trên macOS (Option+Y ra "¥", Option+N là phím chết),
 * và gọi `preventDefault()` để không chèn ký tự.
 */
export function handleKnockShortcut(
  e: { altKey: boolean; code: string; ctrlKey?: boolean; metaKey?: boolean; preventDefault: () => void },
  onAnswer: (accept: boolean) => void,
): boolean {
  if (!e.altKey || e.ctrlKey || e.metaKey) return false;
  if (e.code === "KeyY") {
    e.preventDefault();
    onAnswer(true);
    return true;
  }
  if (e.code === "KeyN") {
    e.preventDefault();
    onAnswer(false);
    return true;
  }
  return false;
}

/** Tính số giây còn lại cho đợt xin vào dựa trên mốc hết hạn `expiresAt`. */
export function remainingSeconds(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

/**
 * Tạo câu tóm tắt yêu cầu xin vào phòng:
 * - 1 người: "An muốn vào Phòng họp A"
 * - Nhiều người: "An và 2 người khác muốn vào Phòng họp A"
 */
export function formatKnockSummary(knocks: { displayName: string }[], zoneName: string): string {
  if (knocks.length === 0) return "";
  const first = knocks[0];
  if (!first) return "";
  if (knocks.length === 1) {
    return `${first.displayName} muốn vào ${zoneName}`;
  }
  return `${first.displayName} và ${knocks.length - 1} người khác muốn vào ${zoneName}`;
}
