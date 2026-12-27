import type { Role } from "@xom/core/rules";
import type { Presence, ServerMessage } from "@xom/protocol";
import type { ServerWebSocket } from "bun";
import { ConnectionLimiter } from "./rate-limit.ts";
import type { SpaceRuntime } from "./space-registry.ts";

export type CloseReason = Extract<ServerMessage, { type: "connection:closing" }>["reason"];

export type ConnState = "await_join" | "joining" | "joined" | "closed";

export class Conn {
  state: ConnState = "await_join";
  ws!: ServerWebSocket<Conn>;
  readonly limiter = new ConnectionLimiter();
  lastSeen: number;
  runtime: SpaceRuntime | null = null;
  presenceState: Exclude<Presence["state"], "offline"> = "online";
  presenceConnectedAt: number | null = null;
  spaceLevel = 1;
  leftExplicitly = false;
  closing = false;
  busy = 0;
  tail: Promise<void> = Promise.resolve();

  constructor(
    readonly userId: string,
    readonly spaceId: string,
    public role: Role,
    readonly openedAt: number,
    readonly guestExpiresAt: number | null = null,
  ) {
    this.lastSeen = openedAt;
  }
}

export const isDead = (c: Conn): boolean => c.closing || c.state === "closed";
