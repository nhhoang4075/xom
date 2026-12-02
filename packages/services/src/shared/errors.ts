import type { ErrorCode } from "@xom/protocol";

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

export const unauthenticated = (message = "Bạn cần đăng nhập.") => new AppError("unauthenticated", message);
export const forbidden = (message = "Bạn không có quyền làm việc này.") => new AppError("forbidden", message);
export const notFound = (message = "Không tìm thấy.") => new AppError("not_found", message);
export const gone = (message: string) => new AppError("gone", message);
export const conflict = (message: string, details?: Record<string, unknown>) =>
  new AppError("conflict", message, details);

export function pgErrorCode(e: unknown): string | undefined {
  const err = e as { errno?: string; code?: string; cause?: { errno?: string; code?: string } };
  return err?.cause?.errno ?? err?.errno ?? err?.cause?.code ?? err?.code;
}
export const isUniqueViolation = (e: unknown) => pgErrorCode(e) === "23505";
