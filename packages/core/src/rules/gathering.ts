import { DAY_MS, MINUTE_MS } from "./time.ts";

export interface ZoneVisitInput {
  userId: string;
  zoneId: string;
  enteredAt: number;
  leftAt: number | null;
}

export interface GatheringOptions {
  minPeople: number;
  minDurationMs: number;
  dipToleranceMs: number;
  reconnectGapMs: number;
  memberMinMs: number;
}

export const GATHERING_DEFAULTS: GatheringOptions = {
  minPeople: 3,
  minDurationMs: 30 * MINUTE_MS,
  dipToleranceMs: 2 * MINUTE_MS,
  reconnectGapMs: 2 * MINUTE_MS,
  memberMinMs: 30 * MINUTE_MS,
};

export const GATHERING_CHECK_WINDOW_MS = 5 * DAY_MS;

export interface DetectedGathering {
  zoneId: string;
  startedAt: number;
  endedAt: number;
  ongoing: boolean;
  members: { userId: string; presentMs: number }[];
}

type Interval = [number, number];

function mergeIntervals(list: Interval[], gap: number): Interval[] {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] - last[1] <= gap) last[1] = Math.max(last[1], iv[1]);
    else out.push([iv[0], iv[1]]);
  }
  return out;
}

function overlapMs(list: Interval[], from: number, to: number): number {
  let sum = 0;
  for (const [a, b] of list) sum += Math.max(0, Math.min(b, to) - Math.max(a, from));
  return sum;
}

export function detectGatherings(
  visits: readonly ZoneVisitInput[],
  now: number,
  opts: GatheringOptions = GATHERING_DEFAULTS,
): DetectedGathering[] {
  const byZone = new Map<string, Map<string, Interval[]>>();
  for (const v of visits) {
    const end = v.leftAt ?? now;
    if (end <= v.enteredAt) continue;
    let users = byZone.get(v.zoneId);
    if (!users) {
      users = new Map();
      byZone.set(v.zoneId, users);
    }
    const list = users.get(v.userId) ?? [];
    list.push([v.enteredAt, end]);
    users.set(v.userId, list);
  }

  const result: DetectedGathering[] = [];
  for (const [zoneId, users] of byZone) {
    const merged = new Map<string, Interval[]>();
    const points: [number, number][] = [];
    for (const [userId, list] of users) {
      const m = mergeIntervals(list, opts.reconnectGapMs);
      merged.set(userId, m);
      for (const [a, b] of m) points.push([a, 1], [b, -1]);
    }
    points.sort((x, y) => x[0] - y[0] || x[1] - y[1]);

    const segments: Interval[] = [];
    let count = 0;
    let segStart: number | null = null;
    for (const [t, d] of points) {
      count += d;
      if (count >= opts.minPeople && segStart === null) segStart = t;
      else if (count < opts.minPeople && segStart !== null) {
        if (t > segStart) segments.push([segStart, t]);
        segStart = null;
      }
    }
    for (const [a, b] of mergeIntervals(segments, opts.dipToleranceMs)) {
      if (b - a < opts.minDurationMs) continue;
      const members: DetectedGathering["members"] = [];
      for (const [userId, list] of merged) {
        const presentMs = overlapMs(list, a, b);
        if (presentMs >= opts.memberMinMs) members.push({ userId, presentMs });
      }
      members.sort((x, y) => y.presentMs - x.presentMs || x.userId.localeCompare(y.userId));
      result.push({ zoneId, startedAt: a, endedAt: b, ongoing: b + opts.dipToleranceMs >= now, members });
    }
  }
  return result.sort((x, y) => x.startedAt - y.startedAt || x.zoneId.localeCompare(y.zoneId));
}
