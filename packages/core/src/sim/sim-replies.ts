import type { Msg, Reject, SimResult, Target } from "./sim-types.ts";

export const emptyResult = (): SimResult => ({ out: [], facts: [] });
export const toUser = (userId: string): Target => ({ kind: "users", userIds: [userId] });

export function ack(
  r: SimResult,
  userId: string,
  clientMsgId: string,
  now: number,
  refId?: string,
): SimResult {
  r.out.push({
    to: toUser(userId),
    message:
      refId === undefined
        ? { type: "message:acked", clientMsgId, t: now }
        : { type: "message:acked", clientMsgId, refId, t: now },
  });
  return r;
}

export function reject(
  r: SimResult,
  userId: string,
  refType: string,
  e: Reject,
  clientMsgId?: string,
): SimResult {
  const message: Msg<"message:rejected"> = { type: "message:rejected", refType, code: e.code };
  if (clientMsgId !== undefined) message.clientMsgId = clientMsgId;
  if (e.detail !== undefined) message.detail = e.detail;
  if (e.retryAfterMs !== undefined) message.retryAfterMs = e.retryAfterMs;
  r.out.push({ to: toUser(userId), message });
  return r;
}
