import { expect, test } from "bun:test";
import type { ServerMessage } from "@xom/protocol";
import {
  canStopRecording,
  formatRecorderError,
  recorderHintText,
  recordingEndToast,
  runRecorderInteraction,
} from "#src/lib/world/recorder-controls.ts";

test("recorder interaction requests when idle, informs while pending and ignores recording", () => {
  const actions: string[] = [];
  const handlers = {
    request: () => actions.push("request"),
    waiting: () => actions.push("waiting"),
  };
  expect(runRecorderInteraction(null, false, handlers)).toBe("request");
  expect(actions).toEqual(["request"]);
  actions.length = 0;
  expect(runRecorderInteraction("pending", false, handlers)).toBe("waiting");
  expect(actions).toEqual(["waiting"]);
  actions.length = 0;
  expect(runRecorderInteraction("recording", false, handlers)).toBe("none");
  expect(actions).toEqual([]);
  expect(runRecorderInteraction(null, true, handlers)).toBe("disabled");
  expect(actions).toEqual([]);
});

test("recorder hint follows the server recording status", () => {
  expect(recorderHintText(null)).toBe("Bắt đầu ghi hình");
  expect(recorderHintText("pending")).toBe("Chờ đồng ý ghi hình");
  expect(recorderHintText("recording")).toBe("Đang ghi hình");
});

test("only the starter or Owner/Admin can see the stop control", () => {
  expect(canStopRecording("member", "viewer", "starter")).toBe(false);
  expect(canStopRecording("member", "starter", "starter")).toBe(true);
  expect(canStopRecording("owner", "viewer", "starter")).toBe(true);
  expect(canStopRecording("admin", "viewer", "starter")).toBe(true);
});

test("recorder rejection codes map to action-specific Vietnamese toasts", () => {
  expect(formatRecorderError("request", "forbidden")).toBe("Bạn không có quyền ghi hình ở đây");
  expect(formatRecorderError("stop", "forbidden")).toBe("Bạn không có quyền ghi hình ở đây");
  expect(formatRecorderError("request", "conflict")).toBe("Camera đang được dùng");
  expect(formatRecorderError("stop", "conflict")).toBe("Không thể dừng lúc này");
  expect(formatRecorderError("request", "rate_limited")).toBe("Thử lại sau ít giây");
  expect(formatRecorderError("stop", "validation_failed")).toBe(
    "Không thể thực hiện thao tác ghi hình. Hãy thử lại.",
  );
});

test("only the requester sees failed or requester-left recording notices", () => {
  const previous = {
    recordingId: "recording-id",
    status: "pending" as const,
    byUserId: "self",
    startedAt: null,
  };
  const state = {
    type: "recorder:state",
    zoneId: "zone-id",
    spaceItemId: "space-item-id",
    recording: null,
    reason: "failed",
    t: 1,
  } satisfies Extract<ServerMessage, { type: "recorder:state" }>;

  expect(recordingEndToast(previous, state, "self")).toBe("Không ghi được. Bạn thử bấm ghi lại nhé.");
  expect(recordingEndToast(previous, { ...state, reason: "requester_left" }, "self")).toBe(
    "Yêu cầu ghi đã huỷ vì bạn rời phòng.",
  );
  expect(recordingEndToast(previous, { ...state, reason: "emptied" }, "self")).toBeNull();
  expect(recordingEndToast({ ...previous, byUserId: "someone-else" }, state, "self")).toBeNull();
  expect(recordingEndToast(previous, { ...state, recording: previous }, "self")).toBeNull();
});
