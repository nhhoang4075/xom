import type { Clock } from "@xom/core/ports/clock";

export const wallClock: Clock = { now: () => new Date() };
