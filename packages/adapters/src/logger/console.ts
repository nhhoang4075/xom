import type { Logger } from "@xom/core/ports/logger";

export function createConsoleLogger(service: string): Logger {
  return {
    info: (message, extra) => console.log(`[${service}] ${message}`, extra ?? ""),
    warn: (message, extra) => console.warn(`[${service}] ${message}`, extra ?? ""),
    error: (message, extra) => console.error(`[${service}] ${message}`, extra ?? ""),
  };
}
