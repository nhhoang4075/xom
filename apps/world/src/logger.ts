/** Giao diện ghi log tối giản của world (thay được trong test). */
export interface Logger {
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
}

/** {@link Logger} mặc định, in ra console với tiền tố `[world]`. */
export const consoleLogger: Logger = {
  info: (m, e) => console.log(`[world] ${m}`, e ?? ""),
  warn: (m, e) => console.warn(`[world] ${m}`, e ?? ""),
  error: (m, e) => console.error(`[world] ${m}`, e ?? ""),
};
