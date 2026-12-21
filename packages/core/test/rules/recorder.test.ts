import { describe, expect, test } from "bun:test";
import { RECORDING_CONSENT_MS } from "@xom/protocol/realtime";
import {
  can,
  canDeleteRecording,
  canReadRecording,
  canRequestRecording,
  canStopRecording,
} from "#src/rules/permissions.ts";
import { canEnterRecording, recordingAutoStop, recordingConsent } from "#src/rules/recorder.ts";

describe("recorder permissions", () => {
  test("members read recordings and only staff can delete them", () => {
    for (const role of ["owner", "admin", "member", "guest"] as const) {
      expect(canReadRecording(role)).toBe(role !== "guest");
      expect(canDeleteRecording(role)).toBe(role === "owner" || role === "admin");
    }
  });
  test("only staff and a member hosting a live meetup may ask, and all need consent", () => {
    for (const role of ["owner", "admin", "member", "guest"] as const) {
      for (const isLiveMeetupHost of [true, false]) {
        const eligible = role === "owner" || role === "admin" || (role === "member" && isLiveMeetupHost);
        expect(canRequestRecording(role, isLiveMeetupHost)).toBe(eligible);
        expect(can(role, "recorder.start", { isLiveMeetupHost, allConsented: true })).toBe(eligible);
        expect(can(role, "recorder.start", { isLiveMeetupHost })).toBe(false);
      }
    }
  });

  test("only staff or the starter may stop", () => {
    expect(canStopRecording("member", "a", "a")).toBe(true);
    expect(canStopRecording("owner", "b", "a")).toBe(true);
    expect(canStopRecording("admin", "b", "a")).toBe(true);
    expect(canStopRecording("member", "b", "a")).toBe(false);
    expect(canStopRecording("guest", "b", "a")).toBe(false);
  });
});

describe("recording consent", () => {
  const requestedAt = 5000;
  const deadline = requestedAt + RECORDING_CONSENT_MS;
  const request = { requestedAt, byUserId: "a", answers: new Map([["b", true]]) };
  const unansweredRequest = { ...request, answers: new Map<string, boolean>() };
  const occupants = new Set(["a", "b"]);

  test("the starter agrees implicitly and only current occupants need to answer", () => {
    expect(recordingConsent(request, new Set(["a"]), requestedAt)).toBe("start");
    expect(recordingConsent(request, new Set(["a", "b", "c"]), requestedAt)).toBe("pending");
    expect(recordingConsent(request, occupants, deadline - 1)).toBe("start");
    expect(recordingConsent(unansweredRequest, occupants, deadline - 1)).toBe("pending");
  });

  test("a refusal does not cancel, because the person who refused leaves the zone", () => {
    const answers = new Map([
      ["b", true],
      ["c", false],
    ]);
    expect(recordingConsent({ ...request, answers }, new Set(["a", "b", "c"]), requestedAt)).toBe("start");
    expect(recordingConsent({ ...request, answers }, new Set(["a", "c", "d"]), requestedAt)).toBe("pending");
    expect(recordingConsent({ ...request, answers }, new Set(["a", "b"]), requestedAt)).toBe("start");
  });

  test("no answer by the 60 second deadline counts as consent", () => {
    expect(recordingConsent(unansweredRequest, occupants, deadline)).toBe("start");
    expect(recordingConsent(unansweredRequest, new Set(["a", "c"]), deadline + 1)).toBe("start");
  });

  test("the requester leaving cancels with requester_left and an empty zone with emptied", () => {
    expect(recordingConsent(request, new Set(["b"]), requestedAt)).toBe("requester_left");
    expect(recordingConsent(request, new Set(["b"]), deadline)).toBe("requester_left");
    expect(recordingConsent(unansweredRequest, new Set(), deadline - 1)).toBe("emptied");
    expect(recordingConsent(unansweredRequest, new Set(), deadline)).toBe("emptied");
  });

  test("while pending only a refusal keeps someone out, and during a recording only consent lets them in", () => {
    expect(canEnterRecording(true, undefined)).toBe(true);
    expect(canEnterRecording(true, true)).toBe(true);
    expect(canEnterRecording(true, false)).toBe(false);
    expect(canEnterRecording(false, undefined)).toBe(false);
    expect(canEnterRecording(false, false)).toBe(false);
    expect(canEnterRecording(false, true)).toBe(true);
  });

  test("stop on empty or at 2 hours from actual start", () => {
    const startedAt = requestedAt + 45_000;
    expect(recordingAutoStop(startedAt, new Set(), startedAt)).toBe("emptied");
    expect(recordingAutoStop(startedAt, occupants, startedAt + 7_199_999)).toBeNull();
    expect(recordingAutoStop(startedAt, occupants, startedAt + 7_200_000)).toBe("time_limit");
  });
});
