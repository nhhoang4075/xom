import { createConsoleLogger } from "@xom/adapters";

export type { Logger } from "@xom/core/ports/logger";

export const consoleLogger = createConsoleLogger("world");
