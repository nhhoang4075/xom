import type { Clock } from "@xom/core/ports/clock";

/** Đồng hồ thật: giờ hệ thống. */
export const systemClock: Clock = { now: () => new Date() };
