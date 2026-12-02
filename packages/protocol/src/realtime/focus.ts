import { z } from "zod";
import { FOCUS_END_REASONS } from "#src/enums.ts";
import { EpochMs, Id, Rhythm, ZoneRhythm, ZoneRhythmKind } from "#src/primitives.ts";
import { ClientMsgId, defineMessage } from "./define.ts";
import { FocusSessionBrief } from "./world.ts";

export const FocusStart = defineMessage(
  "focus:start",
  {
    clientMsgId: ClientMsgId,
    rhythm: Rhythm,
    label: z.string().trim().max(80).optional(),
  },
  {
    direction: "c2s",
    summary:
      "Start a focus session. Each user has only one session; the old session (another tab) ends with reason replaced.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const FocusStop = defineMessage(
  "focus:stop",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Stop the focus session. The time already focused still counts.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const FocusStarted = defineMessage(
  "focus:started",
  { focusSession: FocusSessionBrief, t: EpochMs },
  {
    direction: "s2c",
    summary: "A focus session has started (sent to every tab of the user).",
    audience: "that user",
  },
);

export const FocusCheck = defineMessage(
  "focus:check",
  {
    focusSessionId: Id,
    checkId: Id,
    deadline: EpochMs,
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: 'Asks "Vẫn đang tập trung chứ?" (still focusing?) about once every 60 minutes.',
    audience: "that user",
  },
);

export const FocusConfirm = defineMessage(
  "focus:confirm",
  { focusSessionId: Id, checkId: Id },
  {
    direction: "c2s",
    summary: "Answer the check (one key). Can also be answered over REST from a push notification.",
    rate: { max: 1, perMs: 1000 },
  },
);

export const FocusEnded = defineMessage(
  "focus:ended",
  {
    focusSessionId: Id,
    reason: z.enum(FOCUS_END_REASONS),
    startedAt: EpochMs,
    endedAt: EpochMs,
    focusedMinutes: z.int().nonnegative(),
    t: EpochMs,
  },
  { direction: "s2c", summary: "The focus session ended.", audience: "that user" },
);

export const RhythmStart = defineMessage(
  "rhythm:start",
  { clientMsgId: ClientMsgId, rhythm: ZoneRhythmKind },
  {
    direction: "c2s",
    summary:
      "Turn on a zone rhythm in the zone you are standing in. The person who turns it on joins it automatically.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const RhythmStop = defineMessage(
  "rhythm:stop",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary:
      "Turn off the zone rhythm of the zone you are standing in (anyone in the zone can turn it off, proposed).",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const RhythmJoin = defineMessage(
  "rhythm:join",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary:
      "Join the running zone rhythm of the zone you are standing in (joining midway joins the current cycle).",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const RhythmLeave = defineMessage(
  "rhythm:leave",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Leave the zone rhythm (stay in the zone). Leaving the zone leaves it automatically.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const RhythmState = defineMessage(
  "rhythm:state",
  {
    zoneId: Id,
    zoneRhythm: ZoneRhythm.nullable(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "The zone's rhythm state changed (turned on, turned off, someone joined/left, phase change).",
    audience: "people in the zone (a short form in ZoneState for the whole space)",
  },
);
