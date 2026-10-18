import type { ERROR_CODES } from "@xom/protocol/enums";

/**
 * Mã lỗi nghiệp vụ hợp lệ, lấy từ `ERROR_CODES` của protocol (ví dụ `forbidden`, `not_found`, `conflict`).
 */
export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * Lỗi nghiệp vụ mà use case ném ra.
 * Lớp HTTP đổi `code` thành mã trạng thái; world đổi thành lý do đóng kết nối. `details` là dữ liệu phụ gửi kèm cho client.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Tạo lỗi `unauthenticated` (chưa đăng nhập hoặc token không hợp lệ, HTTP 401). */
export const unauthenticated = (message = "Bạn cần đăng nhập.") => new AppError("unauthenticated", message);
/** Tạo lỗi `forbidden` (đã đăng nhập nhưng không đủ quyền, HTTP 403). */
export const forbidden = (message = "Bạn không có quyền làm việc này.") => new AppError("forbidden", message);
/** Tạo lỗi `not_found` (không có bản ghi, hoặc cố ý giấu sự tồn tại, HTTP 404). */
export const notFound = (message = "Không tìm thấy.") => new AppError("not_found", message);
/** Tạo lỗi `gone`: tài nguyên từng có nhưng đã hết hạn, bị thu hồi hoặc đã dùng (HTTP 410). */
export const gone = (message: string) => new AppError("gone", message);
/** Tạo lỗi `conflict`: thao tác mâu thuẫn với trạng thái hiện tại (HTTP 409). */
export const conflict = (message: string, details?: Record<string, unknown>) =>
  new AppError("conflict", message, details);

/** Lấy mã SQLSTATE của Postgres từ lỗi của lệnh drizzle/Bun.sql, hoặc `undefined` nếu không có. */
export function pgErrorCode(e: unknown): string | undefined {
  const err = e as { errno?: string; code?: string; cause?: { errno?: string; code?: string } };
  return err?.cause?.errno ?? err?.errno ?? err?.cause?.code ?? err?.code;
}
/**
 * Đúng nếu lỗi là vi phạm ràng buộc duy nhất (SQLSTATE `23505`); dùng để đổi thành lỗi thân thiện hoặc thử lại.
 */
export const isUniqueViolation = (e: unknown) => pgErrorCode(e) === "23505";
