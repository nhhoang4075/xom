import type { Rhythm } from "@xom/core/rules/focus";

export type StoredZoneRhythm = {
  zoneId: string;
  rhythm: Exclude<Rhythm, "free">;
  startedAt: number;
  startedBy: string;
  ttlMs: number | null;
};

export interface ZoneRhythmStore {
  load(zoneIds: readonly string[]): Promise<StoredZoneRhythm[]>;
  save(value: Omit<StoredZoneRhythm, "ttlMs">, ttlMs: number | null): Promise<void>;
  delete(zoneId: string): Promise<void>;
}
