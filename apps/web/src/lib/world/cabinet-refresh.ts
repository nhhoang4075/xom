import type { ServerMessage } from "@xom/protocol";

export function shouldRefreshCabinet(msg: ServerMessage): boolean {
  // Thanks is a transient heart effect, not a cabinet list mutation.
  return msg.type === "files:changed" && msg.zoneId === null;
}
