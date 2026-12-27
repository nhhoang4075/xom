import { SPACE_LEVELS, xpForLevel } from "@xom/core/rules";
import type { Fund, LedgerEntry, MyWallets } from "@xom/protocol";
import { formatCoins } from "#src/lib/look/coins.ts";

export const WALLET_LEDGER_LINES = 10;

const REASON_LABELS: Record<LedgerEntry["reason"], string> = {
  focus: "Tập trung",
  gathering: "Tụ họp",
  thanks: "Lời cảm ơn",
  collab_contribution: "Cộng tác",
  file_shared: "Chia sẻ tài liệu",
  meetup_hosted: "Tổ chức sự kiện",
  meetup_on_time: "Đến sự kiện đúng giờ",
  streak: "Chuỗi ngày",
  quest: "Nhiệm vụ",
  fund_share: "Phần chia vào quỹ xóm",
  fund_contribution: "Đóng góp tự nguyện",
  purchase: "Mua đồ",
  refund: "Hoàn tiền",
  adjustment: "Điều chỉnh",
};

export function ledgerReasonLabel(reason: LedgerEntry["reason"]): string {
  return REASON_LABELS[reason];
}

function rewardKey(entry: LedgerEntry): string | null {
  return entry.ref ? `${entry.reason}:${entry.ref.id}:${entry.createdAt}` : null;
}

export function xpByLedgerLine(
  lines: readonly LedgerEntry[],
  xpEntries: readonly LedgerEntry[],
): Map<string, number> {
  const earned = new Map(xpEntries.map((entry) => [rewardKey(entry), entry.delta]));
  const byLine = new Map<string, number>();
  for (const line of lines) {
    const key = rewardKey(line);
    const xp = key === null ? undefined : earned.get(key);
    if (xp !== undefined) byLine.set(line.ledgerEntryId, xp);
  }
  return byLine;
}

export function ledgerXpText(xp: number): string {
  return `+${formatCoins(xp)} điểm kinh nghiệm`;
}

export function ledgerDeltaText(delta: number): string {
  return `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${formatCoins(Math.abs(delta))} Xu`;
}

export type Progress = { fill: number; remaining: number | null };

function progress(current: number, floor: number, next: number | null): Progress {
  if (next === null || next <= floor) return { fill: 1, remaining: null };
  const fill = Math.min(1, Math.max(0, (current - floor) / (next - floor)));
  return { fill, remaining: Math.max(0, next - current) };
}

export function fundLevelProgress(
  fund: Pick<Fund, "spaceLevel" | "totalContributed" | "nextLevelAt">,
): Progress {
  const floor = SPACE_LEVELS.find((def) => def.level === fund.spaceLevel)?.minContributed ?? 0;
  return progress(fund.totalContributed, floor, fund.nextLevelAt);
}

export function userLevelProgress(wallets: Pick<MyWallets, "userLevel" | "xp" | "nextLevelXp">): Progress {
  return progress(wallets.xp, xpForLevel(wallets.userLevel), wallets.nextLevelXp);
}

export type ContributionInput = { ok: true; amount: number } | { ok: false; message: string };

export function parseContribution(text: string, balance: number | null): ContributionInput {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed) || Number(trimmed) < 1) {
    return { ok: false, message: "Nhập số Xu từ 1 trở lên." };
  }
  const amount = Number(trimmed);
  if (!Number.isSafeInteger(amount)) return { ok: false, message: "Nhập số Xu từ 1 trở lên." };
  if (balance !== null && amount > balance) {
    return { ok: false, message: "Số Xu vượt quá số dư ví." };
  }
  return { ok: true, amount };
}

export type ContributionAttempt = { amount: number; key: string };

export function contributionSubmission(
  pending: ContributionAttempt | null,
  text: string,
  balance: number | null,
  makeKey: () => string,
): { ok: true; attempt: ContributionAttempt } | { ok: false; message: string } {
  if (pending) return { ok: true, attempt: pending };
  const parsed = parseContribution(text, balance);
  return parsed.ok ? { ok: true, attempt: { amount: parsed.amount, key: makeKey() } } : parsed;
}

const UNSETTLED_STATUSES = new Set([408, 409, 429]);

export function contributionRefused(status: number): boolean {
  return status >= 400 && status < 500 && !UNSETTLED_STATUSES.has(status);
}

export function digitCount(max: number): number {
  return String(Math.max(Math.floor(max), 1)).length;
}

export function digitWheelFits(availableWidth: number, naturalWidth: number): boolean {
  return (
    Number.isFinite(availableWidth) &&
    Number.isFinite(naturalWidth) &&
    availableWidth >= naturalWidth &&
    naturalWidth > 0
  );
}

export function digitAt(value: number, place: number): number {
  return Math.floor(value / 10 ** place) % 10;
}

export function stepDigit(value: number, place: number, step: number, max: number): number {
  const unit = 10 ** place;
  const next = (((digitAt(value, place) + step) % 10) + 10) % 10;
  const replaced = value - digitAt(value, place) * unit + next * unit;
  return Math.min(Math.max(replaced, 1), Math.max(max, 1));
}

export function contributionPresets(max: number): number[] {
  const fixed = [10, 50, 100].filter((value) => value < max);
  return max >= 1 ? [...fixed, max] : [];
}
