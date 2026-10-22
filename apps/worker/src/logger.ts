/** Giao diện ghi log tối giản của worker (thay được trong test). */
export interface Logger {
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
}

/** {@link Logger} mặc định, in ra console với tiền tố `[worker]`. */
export const consoleLogger: Logger = {
  info: (m, e) => console.log(`[worker] ${m}`, e ?? ""),
  warn: (m, e) => console.warn(`[worker] ${m}`, e ?? ""),
  error: (m, e) => console.error(`[worker] ${m}`, e ?? ""),
};
