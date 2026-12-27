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

export function canInteract(
  activeElement: Element | null | undefined,
  canvasElement: HTMLCanvasElement | null | undefined,
): boolean {
  if (canMove(activeElement, canvasElement)) return true;
  if (!activeElement || !canvasElement) return false;
  if ((activeElement as { tagName?: string }).tagName === "BODY") return true;
  return activeElement.closest("[data-interact-row]") != null;
}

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

export function remainingSeconds(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

export function formatKnockSummary(knocks: { displayName: string }[], zoneName: string): string {
  if (knocks.length === 0) return "";
  const first = knocks[0];
  if (!first) return "";
  if (knocks.length === 1) {
    return `${first.displayName} muốn vào ${zoneName}`;
  }
  return `${first.displayName} và ${knocks.length - 1} người khác muốn vào ${zoneName}`;
}
