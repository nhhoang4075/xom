import type { RecorderRecording, ServerMessage } from "@xom/protocol";

export type RecorderActionKind = "request" | "stop";
export type RecorderLiveStatus = "pending" | "recording";
export type RecorderInteraction = "disabled" | "waiting" | "none" | "request";

type RecorderStateMessage = Extract<ServerMessage, { type: "recorder:state" }>;

export function recorderInteractionAction(
  status: RecorderLiveStatus | null,
  requestInFlight: boolean,
): RecorderInteraction {
  if (requestInFlight) return "disabled";
  if (status === "pending") return "waiting";
  if (status === "recording") return "none";
  return "request";
}

export function runRecorderInteraction(
  status: RecorderLiveStatus | null,
  requestInFlight: boolean,
  handlers: { request: () => void; waiting: () => void },
): RecorderInteraction {
  const action = recorderInteractionAction(status, requestInFlight);
  if (action === "request") handlers.request();
  if (action === "waiting") handlers.waiting();
  return action;
}

export function canStopRecording(role: string, selfUserId: string, startedByUserId: string): boolean {
  return role === "owner" || role === "admin" || selfUserId === startedByUserId;
}

export function recorderHintText(status: RecorderLiveStatus | null): string {
  if (status === "pending") return "Chờ đồng ý ghi hình";
  if (status === "recording") return "Đang ghi hình";
  return "Bắt đầu ghi hình";
}

export function formatRecorderError(action: RecorderActionKind, code: string): string {
  switch (code) {
    case "forbidden":
      return "Bạn không có quyền ghi hình ở đây";
    case "conflict":
      return action === "stop" ? "Không thể dừng lúc này" : "Camera đang được dùng";
    case "rate_limited":
      return "Thử lại sau ít giây";
    default:
      return "Không thể thực hiện thao tác ghi hình. Hãy thử lại.";
  }
}

export function recordingEndToast(
  previous: RecorderRecording | undefined,
  message: RecorderStateMessage,
  selfUserId: string,
): string | null {
  if (message.recording !== null || previous?.byUserId !== selfUserId) return null;
  if (message.reason === "failed") return "Không ghi được. Bạn thử bấm ghi lại nhé.";
  if (message.reason === "requester_left") return "Yêu cầu ghi đã huỷ vì bạn rời phòng.";
  return null;
}
