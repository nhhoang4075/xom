export interface Logger {
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
}

export const consoleLogger: Logger = {
  info: (m, e) => console.log(`[worker] ${m}`, e ?? ""),
  warn: (m, e) => console.warn(`[worker] ${m}`, e ?? ""),
  error: (m, e) => console.error(`[worker] ${m}`, e ?? ""),
};
