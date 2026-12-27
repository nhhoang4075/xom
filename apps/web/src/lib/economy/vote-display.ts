import type { Vote } from "@xom/protocol";
import { ApiError } from "#src/lib/api/client.ts";

const HOUR_MS = 3_600_000;
const FAILED_SHOWN_MS = 24 * HOUR_MS;

export function visibleVotes(votes: Vote[], now: number): Vote[] {
  return votes.filter((vote) => {
    if (vote.state === "open") return true;
    if (vote.state === "passed") return !vote.bought;
    if (vote.state === "cancelled") return false;
    return now - Date.parse(vote.closesAt) < FAILED_SHOWN_MS;
  });
}

export function countdownText(leftMs: number): string {
  const seconds = Math.max(0, Math.ceil(leftMs / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

export function voteStanding(vote: Vote): string | null {
  if (vote.state === "passed") return "Đã thông qua · quỹ chưa đủ Xu";
  if (vote.state !== "open") return "Bình chọn không đủ phiếu";
  return vote.yes >= vote.minYes && vote.yes > vote.no ? "Sẽ qua khi hết hạn" : null;
}

export function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.code === "insufficient_funds" ? "Quỹ xóm chưa đủ Xu" : fallback;
}
