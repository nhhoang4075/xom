import { z } from "zod";
import { RECORDING_END_REASONS, RECORDING_LIVE_STATUSES } from "#src/enums.ts";
import { EpochMs, Id } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { ClientMsgId, defineMessage } from "./define.ts";

export const RECORDING_CONSENT_MS = 60_000;
export const RECORDING_MAX_MS = 2 * 60 * 60 * 1000;
export const RECORDING_LAYOUT_PATH = "/recording-layout";

export const RecorderRecording = named(
  "RecorderRecording",
  z.object({
    recordingId: Id,
    status: z.enum(RECORDING_LIVE_STATUSES),
    byUserId: Id,
    startedAt: EpochMs.nullable(),
  }),
  "A recording that is waiting for consent or running.",
);
export type RecorderRecording = z.infer<typeof RecorderRecording>;

export const RecorderState = named(
  "RecorderState",
  z.object({ zoneId: Id, spaceItemId: Id, recording: RecorderRecording }),
  "A recorder of the space that is waiting for consent or recording.",
);
export type RecorderState = z.infer<typeof RecorderState>;

export const RecorderRequest = defineMessage(
  "recorder:request",
  { clientMsgId: ClientMsgId, spaceItemId: Id },
  {
    direction: "c2s",
    summary:
      "Ask to start the recorder next to the avatar (E). Needs recorder.start; world asks everyone in the zone to agree.",
    ack: true,
    rate: { max: 1, perMs: 10_000 },
  },
);

export const RecorderConsent = defineMessage(
  "recorder:consent",
  { clientMsgId: ClientMsgId, recordingId: Id, accept: z.boolean() },
  {
    direction: "c2s",
    summary:
      "Agree or refuse to be recorded. Someone who refuses is moved just outside the zone and the recording goes ahead; a newcomer who refuses stays outside the zone.",
    ack: true,
    rate: { max: 5, perMs: 1000 },
  },
);

export const RecorderStop = defineMessage(
  "recorder:stop",
  { clientMsgId: ClientMsgId, spaceItemId: Id },
  {
    direction: "c2s",
    summary: "Stop the recording. Allowed to the person who started it and to Owner/Admin.",
    ack: true,
    rate: { max: 2, perMs: 1000 },
  },
);

export const RecorderConsentRequested = defineMessage(
  "recorder:consent_requested",
  { recordingId: Id, zoneId: Id, spaceItemId: Id, byUserId: Id, expiresAt: EpochMs, t: EpochMs },
  {
    direction: "s2c",
    summary:
      "Someone wants to record the zone. Everyone in the zone answers within 60 seconds; no answer counts as consent. A newcomer during a recording gets it at the zone boundary.",
    audience: "everyone in the zone, or one newcomer blocked with reason recording",
  },
);

export const RecorderStateMsg = defineMessage(
  "recorder:state",
  {
    zoneId: Id,
    spaceItemId: Id,
    recording: RecorderRecording.nullable(),
    reason: z.enum(RECORDING_END_REASONS).nullable(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary:
      "The recorder changed: waiting for consent, recording (REC light), or idle again with the reason it ended (limit_reached: LiveKit stopped it early).",
    audience: "the whole space",
  },
);
