import type { Presence } from "@xom/protocol";

export type PresenceRecord = {
  state: Presence["state"];
  activity?: NonNullable<Presence["activity"]>;
  zoneId?: string;
  connectedAt: number;
};

export interface PresenceStore {
  set(spaceId: string, userId: string, presence: PresenceRecord): Promise<void>;
  get(spaceId: string, userId: string): Promise<PresenceRecord | null>;
  getMany(spaceId: string, userIds: readonly string[]): Promise<Map<string, PresenceRecord>>;
  delete(spaceId: string, userId: string): Promise<void>;
}
