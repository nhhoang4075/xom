export interface Logger {
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
}

export const consoleLogger: Logger = {
  info: (m, e) => console.log(`[world] ${m}`, e ?? ""),
  warn: (m, e) => console.warn(`[world] ${m}`, e ?? ""),
  error: (m, e) => console.error(`[world] ${m}`, e ?? ""),
};
