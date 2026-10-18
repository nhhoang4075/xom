/**
 * Port nguồn thời gian: adapter thật dùng đồng hồ hệ thống, bản giả cho test tua thời gian được.
 * Service lấy giờ qua port này thay vì gọi `Date.now()` trực tiếp.
 */
export interface Clock {
  /** Giờ hiện tại theo đồng hồ của port. */
  now(): Date;
}
