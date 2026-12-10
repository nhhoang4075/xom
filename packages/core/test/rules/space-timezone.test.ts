import { describe, expect, test } from "bun:test";
import {
  requestSpaceTimezone,
  type SpaceTimezoneState,
  settleSpaceTimezone,
} from "#src/rules/space-timezone.ts";

const at = (iso: string) => Date.parse(iso);
const VN = "Asia/Ho_Chi_Minh";
const TOKYO = "Asia/Tokyo";
const NY = "America/New_York";

const fresh = (timezone: string): SpaceTimezoneState => ({
  timezone,
  timezoneChangedAt: null,
  pendingTimezone: null,
  timezoneEffectiveAt: null,
});

describe("spec/02 §6.5: a xóm time zone change takes effect at the next 00:00 of the old time zone", () => {
  test("a change at 10:00 in Ho Chi Minh City waits until 00:00 the next day there", () => {
    const now = at("2026-12-08T10:00:00+07:00");
    const r = requestSpaceTimezone(fresh(VN), TOKYO, now);
    expect(r.outcome).toBe("changed");
    expect(r.state).toEqual({
      timezone: VN,
      timezoneChangedAt: now,
      pendingTimezone: TOKYO,
      timezoneEffectiveAt: at("2026-12-09T00:00:00+07:00"),
    });
  });

  test("the pending time zone is effective from that instant, not one millisecond before", () => {
    const pending = requestSpaceTimezone(fresh(VN), TOKYO, at("2026-12-08T10:00:00+07:00")).state;
    expect(settleSpaceTimezone(pending, at("2026-12-08T23:59:59.999+07:00")).timezone).toBe(VN);
    expect(settleSpaceTimezone(pending, at("2026-12-09T00:00:00+07:00"))).toEqual({
      timezone: TOKYO,
      timezoneChangedAt: at("2026-12-08T10:00:00+07:00"),
      pendingTimezone: null,
      timezoneEffectiveAt: null,
    });
  });

  test("the next 00:00 follows daylight saving: a 25-hour day and a 23-hour day in New York", () => {
    expect(
      requestSpaceTimezone(fresh(NY), VN, at("2026-10-31T12:00:00-04:00")).state.timezoneEffectiveAt,
    ).toBe(at("2026-11-01T00:00:00-04:00"));
    expect(
      requestSpaceTimezone(fresh(NY), VN, at("2026-11-01T10:00:00-05:00")).state.timezoneEffectiveAt,
    ).toBe(at("2026-11-02T00:00:00-05:00"));
    expect(
      requestSpaceTimezone(fresh(NY), VN, at("2026-03-08T12:00:00-04:00")).state.timezoneEffectiveAt,
    ).toBe(at("2026-03-09T00:00:00-04:00"));
  });
});

describe("spec/02 §6.5: at most one change per day", () => {
  const first = at("2026-12-08T10:00:00+07:00");
  const pending = requestSpaceTimezone(fresh(VN), TOKYO, first).state;

  test("a second change on the same day of the effective time zone is limited", () => {
    expect(requestSpaceTimezone(pending, NY, at("2026-12-08T23:59:00+07:00")).outcome).toBe("limited");
    expect(requestSpaceTimezone(pending, VN, at("2026-12-08T11:00:00+07:00")).outcome).toBe("limited");
  });

  test("the next day the earlier change is in effect and a new change is allowed", () => {
    const r = requestSpaceTimezone(pending, NY, at("2026-12-09T09:00:00+09:00"));
    expect(r.outcome).toBe("changed");
    expect(r.state.timezone).toBe(TOKYO);
    expect(r.state.pendingTimezone).toBe(NY);
    expect(r.state.timezoneEffectiveAt).toBe(at("2026-12-10T00:00:00+09:00"));
  });

  test("asking again for the time zone already chosen changes nothing and is not counted", () => {
    expect(requestSpaceTimezone(pending, TOKYO, at("2026-12-08T12:00:00+07:00"))).toEqual({
      outcome: "unchanged",
      state: pending,
    });
    expect(requestSpaceTimezone(fresh(VN), VN, first)).toEqual({ outcome: "unchanged", state: fresh(VN) });
  });
});
