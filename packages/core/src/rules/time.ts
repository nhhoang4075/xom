/**
 * Thời gian theo giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7, không có giờ mùa hè).
 * Mọi "ngày" (trần thưởng, chuỗi) và "tuần" (phiếu nghỉ, giới hạn tuần) tính ở đây.
 * Đầu vào là epoch ms; không dùng Date.now() để giữ hàm thuần.
 */

/** Số mili giây trong 1 phút. */
export const MINUTE_MS = 60_000;
/** Số mili giây trong 1 giờ. */
export const HOUR_MS = 60 * MINUTE_MS;
/** Số mili giây trong 1 ngày (24 giờ). */
export const DAY_MS = 24 * HOUR_MS;
/** Lệch múi giờ Việt Nam so với UTC: +7 giờ, tính bằng ms (không có giờ mùa hè). */
export const VN_OFFSET_MS = 7 * HOUR_MS;

/** Số thứ tự ngày theo giờ VN (0 = 01/01/1970 giờ VN) của mốc `t` (epoch ms). Dùng cho trần thưởng theo ngày và chuỗi. */
export function vnDayIndex(t: number): number {
  return Math.floor((t + VN_OFFSET_MS) / DAY_MS);
}

/** Mốc 00:00 giờ VN của ngày `dayIndex`, dạng epoch ms. */
export function vnDayStart(dayIndex: number): number {
  return dayIndex * DAY_MS - VN_OFFSET_MS;
}

/** Chuỗi "YYYY-MM-DD" theo giờ VN của mốc `t`. Khoá Redis `cap:{userId}:{yyyymmdd}:{reason}` dùng dạng bỏ dấu gạch. */
export function vnDayKey(t: number): string {
  return new Date(vnDayIndex(t) * DAY_MS).toISOString().slice(0, 10);
}

/** Số thứ tự tuần của ngày `dayIndex` (thứ Hai là đầu tuần, giờ VN). 01/01/1970 là thứ Năm. */
export function vnWeekIndexOfDay(dayIndex: number): number {
  return Math.floor((dayIndex + 3) / 7);
}

/** Số thứ tự tuần (thứ Hai là đầu tuần) của mốc `t` theo giờ VN. */
export function vnWeekIndex(t: number): number {
  return vnWeekIndexOfDay(vnDayIndex(t));
}

/** Một lát của khoảng thời gian nằm gọn trong một ngày VN, kết quả của {@link splitByVnDay}. */
export interface DaySlice {
  /** Số thứ tự ngày VN ({@link vnDayIndex}) của lát này. */
  day: number;
  /** Đầu lát, epoch ms (bao gồm). */
  from: number;
  /** Cuối lát, epoch ms (không bao gồm). */
  to: number;
}

/** Cắt khoảng [from, to) (epoch ms) theo ranh giới ngày VN, trả các lát theo thứ tự thời gian. Dùng để tính thưởng/chuỗi cho phiên qua nửa đêm. */
export function splitByVnDay(from: number, to: number): DaySlice[] {
  const out: DaySlice[] = [];
  let cur = from;
  while (cur < to) {
    const day = vnDayIndex(cur);
    const end = Math.min(to, vnDayStart(day + 1));
    out.push({ day, from: cur, to: end });
    cur = end;
  }
  return out;
}
