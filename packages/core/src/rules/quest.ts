export type QuestContributions = ReadonlyMap<string, number> | Readonly<Record<string, number>>;

export function questParticipants(contributions: QuestContributions): string[] {
  const entries = contributions instanceof Map ? [...contributions] : Object.entries(contributions);
  return entries
    .filter(([, amount]) => Number.isFinite(amount) && amount > 0)
    .map(([userId]) => userId)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
