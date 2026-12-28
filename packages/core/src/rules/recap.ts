import { DAY_MS, HOUR_MS, MINUTE_MS } from "./time.ts";

export const RECAP = {
  focusMinMs: HOUR_MS,
  draftWindowMs: 7 * DAY_MS,
  maxFiles: 10,
  maxBoardPages: 4,
} as const;

export const FOCUS_RECAP_TITLE = "Phiên tập trung";

export function gatheringRecapTitle(zoneName: string): string {
  return `Tụ họp ở ${zoneName}`;
}

export function focusEarnsRecap(startedAt: number, endedAt: number): boolean {
  return endedAt - startedAt >= RECAP.focusMinMs;
}

export function recapDuration(startedAt: number, endedAt: number): string {
  const minutes = Math.floor((endedAt - startedAt) / MINUTE_MS);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} phút`;
  return rest === 0 ? `${hours} giờ` : `${hours} giờ ${rest} phút`;
}

export interface RecapFacts {
  title: string;
  startedAt: number;
  endedAt: number;
  peopleCount: number;
  zoneName: string | null;
  fileNames: readonly string[];
}

export function recapText(facts: RecapFacts): string {
  const summary = [
    recapDuration(facts.startedAt, facts.endedAt),
    ...(facts.peopleCount > 1 ? [`${facts.peopleCount} người`] : []),
    ...(facts.zoneName ? [facts.zoneName] : []),
  ].join(" · ");
  const lines = [facts.title, summary];
  if (facts.fileNames.length > 0) lines.push(`Tài liệu: ${facts.fileNames.join(", ")}`);
  return lines.join("\n");
}
