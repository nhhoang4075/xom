import { z } from "zod";
import { Id, IsoDateTime } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";

const RadioMimeType = z.enum(["audio/mpeg", "audio/mp4"]);
const Title = z.string().trim().min(1).max(80);
const Duration = z.int().min(10_000).max(900_000);
const Position = z.int().positive();
const Revision = z.string().regex(/^[a-f0-9]{32}$/);

export const RadioTrack = named(
  "RadioTrack",
  z.object({
    kind: z.literal("uploaded"),
    trackId: Id,
    title: Title,
    mimeType: RadioMimeType,
    durationMs: Duration,
    position: Position,
  }),
);
export type RadioTrack = z.output<typeof RadioTrack>;

export const RadioDiscTrack = named(
  "RadioDiscTrack",
  z.object({
    kind: z.literal("disc"),
    trackId: Id,
    discId: Id,
    title: Title,
    artist: z.string(),
    durationMs: Duration,
    position: Position,
  }),
);
export type RadioDiscTrack = z.output<typeof RadioDiscTrack>;

export const RadioPlaylist = named(
  "RadioPlaylist",
  z.object({
    playlistRevision: Revision,
    items: z
      .array(
        z.discriminatedUnion("kind", [
          z.object({
            kind: z.literal("built_in"),
            trackId: z.literal("chill-lofi"),
            title: Title,
            durationMs: Duration,
            position: z.literal(0),
          }),
          RadioTrack,
          RadioDiscTrack,
        ]),
      )
      .min(1)
      .refine((items) => items.filter((item) => item.kind === "uploaded").length <= 20),
  }),
);
export type RadioPlaylist = z.output<typeof RadioPlaylist>;

export const CreateRadioTrackRequest = named(
  "CreateRadioTrackRequest",
  z.strictObject({
    title: Title,
    mimeType: RadioMimeType,
    sizeBytes: z
      .int()
      .min(1)
      .max(15 * 1024 * 1024),
  }),
);
export type CreateRadioTrackRequest = z.output<typeof CreateRadioTrackRequest>;

const CreateRadioTrackResponse = named(
  "CreateRadioTrackResponse",
  z.object({
    trackId: Id,
    uploadUrl: z.url(),
    uploadHeaders: z.record(z.string(), z.string()),
  }),
);
const CompleteRadioTrackRequest = named(
  "CompleteRadioTrackRequest",
  z.strictObject({
    rightsConfirmed: z.literal(true),
  }),
);
const OrderRadioTracksRequest = named(
  "OrderRadioTracksRequest",
  z.strictObject({
    trackIds: z.array(Id),
  }),
);
export type RadioTrackStream = z.output<typeof RadioTrackStream>;
export const RadioTrackStream = named(
  "RadioTrackStream",
  z.object({ url: z.url(), aacUrl: z.url().optional(), expiresAt: IsoDateTime }),
);
const SpaceParams = z.object({ spaceId: Id });
const TrackParams = z.object({ trackId: Id });

export const radioTrackEndpoints = [
  defineEndpoint({
    operationId: "addRadioDiscTrack",
    method: "PUT",
    path: "/spaces/:spaceId/radio-tracks/discs/:discId",
    tag: "radio",
    summary: "Append an owned disc to the shared radio playlist once",
    auth: "user",
    permission: "owner or admin of the owning space",
    params: SpaceParams.extend({ discId: Id }),
    response: RadioPlaylist,
  }),
  defineEndpoint({
    operationId: "createRadioTrack",
    method: "POST",
    path: "/spaces/:spaceId/radio-tracks",
    tag: "radio",
    summary: "Reserve a private radio upload",
    auth: "user",
    permission: "owner or admin",
    params: SpaceParams,
    body: CreateRadioTrackRequest,
    status: 201,
    response: CreateRadioTrackResponse,
  }),
  defineEndpoint({
    operationId: "completeRadioTrack",
    method: "POST",
    path: "/radio-tracks/:trackId/complete",
    tag: "radio",
    summary: "Verify and add an uploaded track",
    auth: "user",
    permission: "uploader still owner or admin",
    params: TrackParams,
    body: CompleteRadioTrackRequest,
    status: 200,
    response: RadioTrack,
    notes: "An MP3 without a Xing or VBRI header needs a full file read to measure duration.",
  }),
  defineEndpoint({
    operationId: "listRadioTracks",
    method: "GET",
    path: "/spaces/:spaceId/radio-tracks",
    tag: "radio",
    summary: "Read the private xóm playlist",
    auth: "user",
    permission: "current space member",
    params: SpaceParams,
    response: RadioPlaylist,
  }),
  defineEndpoint({
    operationId: "orderRadioTracks",
    method: "PUT",
    path: "/spaces/:spaceId/radio-tracks/order",
    tag: "radio",
    summary: "Reorder uploaded tracks and owned discs",
    auth: "user",
    permission: "owner or admin",
    params: SpaceParams,
    body: OrderRadioTracksRequest,
    response: RadioPlaylist,
  }),
  defineEndpoint({
    operationId: "deleteRadioTrack",
    method: "DELETE",
    path: "/radio-tracks/:trackId",
    tag: "radio",
    summary: "Remove an upload or an owned disc from the playlist",
    auth: "user",
    permission: "owner or admin",
    params: TrackParams,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "getRadioTrackStream",
    method: "GET",
    path: "/radio-tracks/:trackId/stream",
    tag: "radio",
    summary: "Sign a private upload or owned disc for playback",
    auth: "user",
    permission: "current space member",
    params: TrackParams,
    response: RadioTrackStream,
  }),
] as const;
