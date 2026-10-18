/**
 * Phát hiện tụ họp từ `zone_visits`. Nguồn: spec/02-domain.md §4.5.
 * Tụ họp = khoảng thời gian liên tục có ≥ 3 thành viên cùng ở một zone, kéo dài ≥ 30 phút.
 */
import { MINUTE_MS } from "./time.ts";

/** Một lần ở trong zone (ZoneVisit) làm đầu vào cho {@link detectGatherings}. */
export interface ZoneVisitInput {
  /** ID thành viên. */
  userId: string;
  /** ID zone. */
  zoneId: string;
  /** Lúc vào zone, epoch ms. */
  enteredAt: number;
  /** Lúc rời zone, epoch ms; `null` = vẫn đang ở trong zone. */
  leftAt: number | null;
}

/** Tham số phát hiện tụ họp. Thời gian tính bằng ms. */
export interface GatheringOptions {
  /** Số thành viên tối thiểu cùng ở một zone. */
  minPeople: number;
  /** Thời lượng liên tục tối thiểu của một tụ họp. */
  minDurationMs: number;
  /** Số người tụt dưới ngưỡng trong khoảng này thì không làm đứt tụ họp. */
  dipToleranceMs: number;
  /** Cùng một người ra rồi vào lại trong khoảng này (rớt mạng, ra lấy nước) coi như liền. */
  reconnectGapMs: number;
  /** Thành viên được tính (được thưởng) khi có mặt trong tụ họp tổng cộng ≥ khoảng này. */
  memberMinMs: number;
}

/** Giá trị mặc định: 3 người, 30 phút (đã chốt); các khoảng dung sai 2 phút là đề xuất. */
export const GATHERING_DEFAULTS: GatheringOptions = {
  minPeople: 3,
  minDurationMs: 30 * MINUTE_MS,
  dipToleranceMs: 2 * MINUTE_MS,
  reconnectGapMs: 2 * MINUTE_MS,
  memberMinMs: 30 * MINUTE_MS,
};

/** Một tụ họp (Gathering) phát hiện được từ các ZoneVisit. */
export interface DetectedGathering {
  /** ID zone. */
  zoneId: string;
  /** Lúc bắt đầu, epoch ms. */
  startedAt: number;
  /** Lúc kết thúc (hoặc tới nay nếu còn diễn ra), epoch ms. */
  endedAt: number;
  /** Còn có thể nối dài (kết thúc + dung sai > now). Worker chỉ chốt và thưởng khi `ongoing = false`. */
  ongoing: boolean;
  /** Các thành viên đủ điều kiện, kèm tổng ms có mặt; sắp theo `presentMs` giảm dần. */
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

/**
 * Phát hiện tụ họp từ các ZoneVisit. Worker gọi định kỳ. Hàm thuần: caller chỉ truyền visit của thành viên (không phải `guest`) trong cửa sổ cần xét.
 * Trả các tụ họp theo thứ tự thời gian, mỗi zone tính riêng.
 */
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
    // Ra trước vào sau tại cùng mốc để không đếm thừa.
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
      result.push({ zoneId, startedAt: a, endedAt: b, ongoing: b + opts.dipToleranceMs > now, members });
    }
  }
  return result.sort((x, y) => x.startedAt - y.startedAt || x.zoneId.localeCompare(y.zoneId));
}
