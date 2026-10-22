/** Một job đã xếp hàng: tên hàng (`queue`), dữ liệu JSON và (tuỳ chọn) khoá chống trùng. */
export type JobOptions = {
  /** Chờ tối thiểu bấy nhiêu mili-giây rồi mới chạy (job hẹn giờ, ví dụ nhắc 10 phút trước sự kiện). */
  delayMs?: number;
  /** Cùng `jobId` trong một hàng chỉ xếp một lần; gọi lại khi job còn chờ thì bỏ qua (chống đặt nhắc trùng). */
  jobId?: string;
};

/** Hàm xử lý job. Ném lỗi = job thất bại và được thử lại theo cấu hình của adapter. */
export type JobHandler = (data: unknown, job: { id: string; attempt: number }) => Promise<void>;

/** Tay cầm để dừng worker xử lý hàng. */
export type JobWorkerHandle = {
  /** Ngừng nhận job mới và chờ job đang chạy xong. */
  stop(): Promise<void>;
};

/**
 * Port hàng đợi job hẹn giờ cho việc nội bộ của worker (spec/03 §4: BullMQ, bản giả chạy ngay;
 * spec/_decisions.md: "BullMQ chỉ cho job nội bộ", luồng sự kiện đi qua EventBus).
 * Ví dụ: nhắc sự kiện 10 phút trước giờ bắt đầu (spec/03 §7), dọn file xoá mềm.
 */
export interface JobQueue {
  /** Xếp một job vào hàng `queue`. `data` phải là JSON thuần. */
  enqueue(queue: string, data: unknown, options?: JobOptions): Promise<void>;

  /** Đăng ký xử lý các job của hàng `queue`. Mỗi hàng chỉ nên có một handler trong một tiến trình. */
  process(queue: string, handler: JobHandler): Promise<JobWorkerHandle>;
}
