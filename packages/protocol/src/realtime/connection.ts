import { z } from "zod";
import { CLOSE_REASONS } from "#src/enums.ts";
import { EpochMs, ErrorCode } from "#src/primitives.ts";
import { ClientMsgId, defineMessage, perSecond } from "./define.ts";

export const PROTOCOL_VERSION = 7;

export const ConnectionPing = defineMessage(
  "connection:ping",
  { clientT: EpochMs },
  {
    direction: "c2s",
    summary: "Application-level heartbeat, every 1 second. Used to measure RTT and estimate server time.",
    rate: perSecond(1),
  },
);

export const ConnectionPong = defineMessage(
  "connection:pong",
  {
    clientT: EpochMs,
    t: EpochMs,
    tick: z.int().nonnegative(),
    late: z.int().nonnegative(),
    slackMs: z.number().optional(),
  },
  {
    direction: "s2c",
    summary: "Reply to connection:ping: echoes clientT, with server time t, tick, late and slackMs.",
    audience: "the ping sender",
  },
);

export const ConnectionClosing = defineMessage(
  "connection:closing",
  {
    reason: z.enum(CLOSE_REASONS),
    retryable: z.boolean(),
    retryAfterMs: z.int().nonnegative().optional(),
  },
  {
    direction: "s2c",
    summary:
      "The server is about to close the connection (a close frame follows immediately). Tells the client whether to reconnect.",
    audience: "the connection being closed",
  },
);

export const MessageAcked = defineMessage(
  "message:acked",
  {
    clientMsgId: ClientMsgId,
    refId: z.string().optional(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary:
      "Acknowledges that a C→S message with a clientMsgId was processed. Resending the same clientMsgId returns the old ack (deduplication).",
    audience: "the sender",
  },
);

export const MessageRejected = defineMessage(
  "message:rejected",
  {
    clientMsgId: ClientMsgId.optional(),
    refType: z.string().max(64),
    code: ErrorCode,
    detail: z.string().max(500).optional(),
    retryAfterMs: z.int().nonnegative().optional(),
  },
  {
    direction: "s2c",
    summary: "Rejects a C→S message: bad schema, missing permission, rate exceeded, wrong state.",
    audience: "the sender",
  },
);
