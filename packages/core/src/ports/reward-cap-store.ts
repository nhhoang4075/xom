export interface RewardCapEntry {
  key: string;
  ttlSeconds: number;
}

export interface RewardCapCounter extends RewardCapEntry {
  retained?: RewardCapEntry;
}

export interface RewardCapReservation {
  receipt: RewardCapEntry;
  count?: RewardCapCounter;
  coins?: RewardCapCounter;
  expiresAtMs?: number;
}

export type CalculateCappedCoins = (usedCount: number, earnedCoins: number) => number;

export interface RewardCapStore {
  readReceipt(key: string): Promise<number | null>;
  reserve(
    reservation: RewardCapReservation,
    calculate: CalculateCappedCoins,
  ): Promise<{ coins: number; replayed: boolean } | null>;
}
