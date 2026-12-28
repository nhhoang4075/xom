export type TableTennisRecord = { userId: string; wins: number; losses: number };

const winRate = (record: TableTennisRecord) => record.wins / (record.wins + record.losses || 1);

export function rankTableTennis(
  results: readonly { winnerId: string; loserId: string }[],
): TableTennisRecord[] {
  const records = new Map<string, TableTennisRecord>();
  const recordOf = (userId: string) => {
    const record = records.get(userId) ?? { userId, wins: 0, losses: 0 };
    records.set(userId, record);
    return record;
  };
  for (const { winnerId, loserId } of results) {
    recordOf(winnerId).wins += 1;
    recordOf(loserId).losses += 1;
  }
  return [...records.values()].sort(
    (a, b) => b.wins - a.wins || winRate(b) - winRate(a) || a.userId.localeCompare(b.userId),
  );
}
