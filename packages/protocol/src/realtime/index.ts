import { z } from "zod";
import { named } from "#src/registry.ts";
import * as C from "./chat.ts";
import * as K from "./connection.ts";
import { messageDefs } from "./define.ts";
import * as F from "./focus.ts";
import * as M from "./media.ts";
import * as R from "./recorder.ts";
import * as S from "./space-state.ts";
import * as T from "./table-tennis.ts";
import * as W from "./world.ts";
import * as Z from "./zone.ts";

export * from "./chat.ts";
export * from "./connection.ts";
export {
  ClientMsgId,
  type Direction,
  type MessageDef,
  messageDefs,
  messageSchemaId,
  type RateLimit,
} from "./define.ts";
export * from "./focus.ts";
export * from "./media.ts";
export * from "./recorder.ts";
export * from "./space-state.ts";
export * from "./table-tennis.ts";
export * from "./world.ts";
export * from "./zone.ts";

export const ClientMessage = named(
  "ClientMessage",
  z.discriminatedUnion("type", [
    K.ConnectionPing,
    W.SpaceJoin,
    W.SpaceLeave,
    W.AvatarMove,
    W.AvatarUnstuck,
    W.CameraView,
    W.PresenceSet,
    W.EmoteSend,
    W.MapPingSend,
    W.NpcAction,
    Z.ZoneLock,
    Z.ZoneUnlock,
    Z.ZoneKnock,
    Z.ZoneCancelKnock,
    Z.ZoneAnswer,
    Z.MediaRenew,
    Z.MediaSetPublishing,
    M.MediaMuteMember,
    C.ChatSend,
    F.FocusStart,
    F.FocusStop,
    F.FocusConfirm,
    F.RhythmStart,
    F.RhythmStop,
    F.RhythmJoin,
    F.RhythmLeave,
    S.ItemSetState,
    S.ThanksSend,
    T.TableTennisJoin,
    T.TableTennisAim,
    T.TableTennisSwing,
    T.TableTennisLeave,
    T.TableTennisRematch,
    T.TableTennisWatch,
    T.TableTennisUnwatch,
    R.RecorderRequest,
    R.RecorderConsent,
    R.RecorderStop,
  ]),
  "Every message the client sends to world.",
);
export type ClientMessage = z.infer<typeof ClientMessage>;

export const ServerMessage = named(
  "ServerMessage",
  z.discriminatedUnion("type", [
    K.ConnectionPong,
    K.ConnectionClosing,
    K.MessageAcked,
    K.MessageRejected,
    W.SpaceSnapshot,
    W.AvatarsDelta,
    W.AvatarJoined,
    W.AvatarLeft,
    W.AvatarLookChanged,
    W.PresenceChanged,
    W.EmoteShown,
    W.MapPingShown,
    W.NpcState,
    W.NpcResult,
    Z.ZoneEntered,
    Z.ZoneLeft,
    Z.ZoneBlocked,
    Z.ZoneLocked,
    Z.ZoneUnlocked,
    Z.ZoneAccessChanged,
    Z.ZoneKnocked,
    Z.ZoneKnockAnswered,
    Z.ZoneConfigured,
    Z.MediaGranted,
    Z.MediaPublishingChanged,
    Z.MediaRevoked,
    M.MediaMuted,
    C.ChatMessageMsg,
    C.ChatHistory,
    C.ChatRemoved,
    F.FocusStarted,
    F.FocusCheck,
    F.FocusEnded,
    F.RhythmState,
    S.ItemPlaced,
    S.ItemMoved,
    S.ItemRemoved,
    S.ItemStateChanged,
    S.AreaUnlocked,
    S.QuestProgressed,
    S.SpaceLevelChanged,
    S.WalletChanged,
    S.FilesChanged,
    S.MeetupStarting,
    S.MeetupStarted,
    S.MeetupChanged,
    S.MeetupRsvpChanged,
    S.MeetupEnded,
    S.ThanksGiven,
    S.NotificationCreated,
    T.TableTennisState,
    T.TableTennisSpectatorState,
    T.TableTennisWatchEnded,
    T.TableTennisTablesChanged,
    R.RecorderConsentRequested,
    R.RecorderStateMsg,
  ]),
  "Every message world sends to the client.",
);
export type ServerMessage = z.infer<typeof ServerMessage>;

export type ClientMessageType = ClientMessage["type"];
export type ServerMessageType = ServerMessage["type"];
export type MessageOf<T extends ClientMessageType | ServerMessageType> = Extract<
  ClientMessage | ServerMessage,
  { type: T }
>;

export const messageDefByType: ReadonlyMap<string, (typeof messageDefs)[number]> = new Map(
  messageDefs.map((d) => [d.type, d]),
);
