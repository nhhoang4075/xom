/** Giao diện ghi log tối giản; app truyền vào use case cần ghi log. */
export interface Logger {
  info(message: string, extra?: unknown): void;
  warn(message: string, extra?: unknown): void;
  error(message: string, extra?: unknown): void;
}
