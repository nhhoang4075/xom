/**
 * Thời gian theo giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7, không có giờ mùa hè).
 * Mọi "ngày" (trần thưởng, chuỗi) và "tuần" (phiếu nghỉ, giới hạn tuần) tính ở đây.
 * Đầu vào là epoch ms; không dùng Date.now() để giữ hàm thuần.
 */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
export const VN_OFFSET_MS = 7 * HOUR_MS;

/** Số thứ tự ngày theo giờ VN (0 = 01/01/1970 giờ VN). */
export function vnDayIndex(t: number): number {
  return Math.floor((t + VN_OFFSET_MS) / DAY_MS);
}

/** Mốc 00:00 giờ VN của ngày `dayIndex`, dạng epoch ms. */
export function vnDayStart(dayIndex: number): number {
  return dayIndex * DAY_MS - VN_OFFSET_MS;
}

/** "YYYY-MM-DD" theo giờ VN; dùng cho khoá Redis `cap:{userId}:{yyyymmdd}:{reason}` (bỏ dấu gạch). */
export function vnDayKey(t: number): string {
  return new Date(vnDayIndex(t) * DAY_MS).toISOString().slice(0, 10);
}

/** Số thứ tự tuần (thứ Hai là đầu tuần) theo giờ VN. 01/01/1970 là thứ Năm. */
export function vnWeekIndexOfDay(dayIndex: number): number {
  return Math.floor((dayIndex + 3) / 7);
}

export function vnWeekIndex(t: number): number {
  return vnWeekIndexOfDay(vnDayIndex(t));
}

export interface DaySlice {
  day: number;
  from: number;
  to: number;
}

/** Cắt khoảng [from, to) theo ranh giới ngày VN. */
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
