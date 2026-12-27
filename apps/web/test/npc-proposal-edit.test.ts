import { describe, expect, test } from "bun:test";
import { NpcProposal } from "@xom/protocol";
import { proposalInstant, proposalUpdate } from "#src/lib/calendar/proposal-edit.ts";
import { zonedParts } from "#src/lib/calendar/zoned-time.ts";

const event = {
  title: "New title",
  description: "Old details ",
  kind: "meeting" as const,
  visibility: "members" as const,
  zoneId: "018f77c5-3a66-7e11-8fb3-abcde1234567",
  reserveZone: true,
  startsAt: "2026-11-01T06:30:43.619Z",
  endsAt: "2026-11-01T07:30:27.205Z",
};
const proposal = NpcProposal.parse({ action: "update", changedFields: ["title"], event });

describe("calendar proposal edits", () => {
  test("a confirmed title proposal omits untouched schedule and notes", () => {
    expect(proposalUpdate(proposal, event)).toEqual({ title: "New title" });
  });
  test("manual edits are included alongside the proposed fields", () => {
    expect(proposalUpdate(proposal, { ...event, description: "Updated" })).toEqual({
      title: "New title",
      description: "Updated",
    });
  });
  test("clearing the selected zone also clears its reservation", () => {
    expect(proposalUpdate(proposal, { ...event, zoneId: null, reserveZone: false })).toEqual({
      title: "New title",
      zoneId: null,
      reserveZone: false,
    });
  });
  test("untouched times preserve seconds, milliseconds and ambiguous local hour", () => {
    for (const instant of [event.startsAt, event.endsAt, "2026-11-01T05:30:00Z", "2026-11-01T06:30:00Z"]) {
      const { date, time } = zonedParts(Date.parse(instant), "America/New_York");
      expect(proposalInstant(instant, date, time, "America/New_York")).toBe(instant);
    }
  });
  test("a proposed time is included without rounding", () => {
    expect(proposalUpdate({ ...proposal, changedFields: ["startsAt"] }, event)).toEqual({
      startsAt: event.startsAt,
    });
  });
  test("an older proposal without a change mask is not submitted", () => {
    expect(() => proposalUpdate(NpcProposal.parse({ action: "update", event }), event)).toThrow();
  });
  test("invalid local dates are rejected rather than normalized", () => {
    expect(() => proposalInstant(event.startsAt, "2026-02-30", "12:00", "Asia/Ho_Chi_Minh")).toThrow();
  });
  test("the wire schema rejects unknown changed fields", () => {
    expect(NpcProposal.safeParse({ action: "update", event, changedFields: ["wrong"] }).success).toBe(false);
  });
});
