/**
 * Ngày và tuần theo múi giờ IANA truyền vào (spec/02-domain.md §1 nguyên tắc 5, §6.5, §8).
 * "Ngày" là ngày lịch (YYYY-MM-DD) trong múi giờ đó, "tuần" bắt đầu thứ Hai. Luật cá nhân truyền múi giờ hiệu lực
 * của user, luật của cả xóm truyền `spaces.timezone`.
 * Dùng `Intl` nên đúng cả ngày chuyển giờ mùa hè (ngày dài 23 hoặc 25 giờ, có nơi lệch 30 phút): không cộng offset
 * cố định, không chia epoch ms cho {@link DAY_MS} để ra ngày.
 * Đầu vào là epoch ms; không dùng Date.now() để giữ hàm thuần. Múi giờ không hợp lệ làm `Intl` ném `RangeError`
 * (server kiểm tra `timeZone` ngay khi nhận, xem §6.1).
 */

/** Số mili giây trong 1 phút. */
export const MINUTE_MS = 60_000;
/** Số mili giây trong 1 giờ. */
export const HOUR_MS = 60 * MINUTE_MS;
/** Số mili giây trong 1 ngày lịch UTC (24 giờ). Chỉ dùng cho độ dài tính theo UTC; một ngày theo múi giờ có thể dài 23 hoặc 25 giờ. */
export const DAY_MS = 24 * HOUR_MS;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    formatters.set(tz, f);
  }
  return f;
}

/**
 * Số thứ tự ngày của mốc `t` (epoch ms) theo múi giờ `tz`: số ngày lịch kể từ 01/01/1970 (= 0) tính theo lịch của
 * chính múi giờ đó. Dùng cho trần thưởng theo ngày và chuỗi.
 */
export function dayIndex(t: number, tz: string): number {
  let y = 1970;
  let m = 1;
  let d = 1;
  for (const p of formatterFor(tz).formatToParts(t)) {
    if (p.type === "year") y = Number(p.value);
    else if (p.type === "month") m = Number(p.value);
    else if (p.type === "day") d = Number(p.value);
  }
  const utc = new Date(0);
  utc.setUTCFullYear(y, m - 1, d); // setUTCFullYear để năm 0-99 không bị đổi thành 19xx
  return Math.floor(utc.getTime() / DAY_MS);
}

/**
 * Mốc bắt đầu của ngày `day` ({@link dayIndex}) theo múi giờ `tz`, dạng epoch ms: thời điểm sớm nhất có ngày lịch
 * là `day`. Thường là 00:00; nếu múi giờ nhảy qua nửa đêm (giờ mùa hè) thì là giờ hợp lệ đầu tiên của ngày.
 */
export function dayStart(day: number, tz: string): number {
  // dayIndex(t, tz) không giảm theo t. Offset thật nằm trong [-12h, +14h] nên ±24h quanh 00:00 UTC của `day` là chặn an toàn.
  let lo = day * DAY_MS - DAY_MS; // dayIndex(lo) < day
  let hi = day * DAY_MS + DAY_MS; // dayIndex(hi) >= day
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayIndex(mid, tz) >= day) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Chuỗi "YYYY-MM-DD" của ngày lịch chứa mốc `t` theo múi giờ `tz`. Khoá Redis `cap:{userId}:{yyyymmdd}:{reason}` dùng dạng bỏ dấu gạch. */
export function dayKey(t: number, tz: string): string {
  return new Date(dayIndex(t, tz) * DAY_MS).toISOString().slice(0, 10);
}

/** Số thứ tự tuần của ngày `day` (thứ Hai là đầu tuần). 01/01/1970 là thứ Năm. Không phụ thuộc múi giờ vì `day` đã là ngày lịch. */
export function weekIndexOfDay(day: number): number {
  return Math.floor((day + 3) / 7);
}

/** Số thứ tự tuần (thứ Hai là đầu tuần) của mốc `t` theo múi giờ `tz`. */
export function weekIndex(t: number, tz: string): number {
  return weekIndexOfDay(dayIndex(t, tz));
}

/** Một lát của khoảng thời gian nằm gọn trong một ngày theo múi giờ, kết quả của {@link splitByDay}. */
export interface DaySlice {
  /** Số thứ tự ngày ({@link dayIndex}) của lát này. */
  day: number;
  /** Đầu lát, epoch ms (bao gồm). */
  from: number;
  /** Cuối lát, epoch ms (không bao gồm). */
  to: number;
}

/** Cắt khoảng [from, to) (epoch ms) theo ranh giới ngày của múi giờ `tz`, trả các lát theo thứ tự thời gian. Dùng để tính thưởng/chuỗi cho phiên qua nửa đêm. */
export function splitByDay(from: number, to: number, tz: string): DaySlice[] {
  const out: DaySlice[] = [];
  let cur = from;
  while (cur < to) {
    const day = dayIndex(cur, tz);
    const end = Math.min(to, dayStart(day + 1, tz));
    out.push({ day, from: cur, to: end });
    cur = end;
  }
  return out;
}
