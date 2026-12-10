export interface RewardCapStore {
  get(key: string): Promise<number>;
  add(key: string, delta: number, ttlSeconds: number): Promise<number>;
}
