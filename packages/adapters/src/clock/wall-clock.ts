import type { Clock } from "@xom/core/ports/clock";

export const systemClock: Clock = { now: () => new Date() };
