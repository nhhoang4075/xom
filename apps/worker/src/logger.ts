import type { Logger } from "@xom/core/ports/logger";

export const consoleLogger: Logger = {
  info: (m, e) => console.log(`[worker] ${m}`, e ?? ""),
  warn: (m, e) => console.warn(`[worker] ${m}`, e ?? ""),
  error: (m, e) => console.error(`[worker] ${m}`, e ?? ""),
};
