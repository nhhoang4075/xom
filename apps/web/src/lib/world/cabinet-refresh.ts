import type { ServerMessage } from "@xom/protocol";

export function shouldRefreshCabinet(msg: ServerMessage): boolean {
  return msg.type === "files:changed" && msg.zoneId === null;
}
