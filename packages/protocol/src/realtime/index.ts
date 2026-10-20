/**
 * Mọi message realtime (WebSocket, MessagePack) giữa client và apps/world.
 * Phân biệt bằng trường `type` theo quy tắc `entity:verb` (glossary §1).
 * Spec: spec/04-realtime.md.
 */
import { z } from "zod";
import { named } from "#src/registry.ts";
import * as C from "./chat.ts";
import * as K from "./connection.ts";
import { messageDefs } from "./define.ts";
import * as F from "./focus.ts";
import * as S from "./space-state.ts";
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
export * from "./space-state.ts";
export * from "./world.ts";
export * from "./zone.ts";

/**
 * Union phân biệt theo `type` của mọi message client gửi lên world (C→S).
 * World giải mã bằng `decodeClientMessage`; client mã hoá bằng `encodeClientMessage`.
 */
export const ClientMessage = named(
  "ClientMessage",
  z.discriminatedUnion("type", [
    K.ConnectionPing,
    W.SpaceJoin,
    W.SpaceLeave,
    W.AvatarMove,
    W.CameraView,
    W.PresenceSet,
    W.EmoteSend,
    Z.ZoneLock,
    Z.ZoneUnlock,
    Z.ZoneKnock,
    Z.ZoneCancelKnock,
    Z.ZoneAnswer,
    Z.MediaRenew,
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
  ]),
  "Mọi message client gửi lên world.",
);
/** Kiểu TypeScript của {@link ClientMessage}. */
export type ClientMessage = z.infer<typeof ClientMessage>;

/**
 * Union phân biệt theo `type` của mọi message world gửi xuống client (S→C).
 * Client giải mã bằng `decodeServerMessage`; world mã hoá bằng `encodeServerMessage`.
 */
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
    Z.ZoneEntered,
    Z.ZoneLeft,
    Z.ZoneBlocked,
    Z.ZoneLocked,
    Z.ZoneUnlocked,
    Z.ZoneKnocked,
    Z.ZoneKnockAnswered,
    Z.ZoneConfigured,
    Z.MediaGranted,
    Z.MediaRevoked,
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
    S.MeetupEnded,
    S.ThanksGiven,
    S.NotificationCreated,
  ]),
  "Mọi message world gửi xuống client.",
);
/** Kiểu TypeScript của {@link ServerMessage}. */
export type ServerMessage = z.infer<typeof ServerMessage>;

/** Các giá trị `type` hợp lệ của message client, ví dụ `"avatar:move"`. */
export type ClientMessageType = ClientMessage["type"];
/** Các giá trị `type` hợp lệ của message server, ví dụ `"space:snapshot"`. */
export type ServerMessageType = ServerMessage["type"];
/** Lấy kiểu message đầy đủ từ `type` của nó, ví dụ `MessageOf<"chat:send">`. */
export type MessageOf<T extends ClientMessageType | ServerMessageType> = Extract<
  ClientMessage | ServerMessage,
  { type: T }
>;

/** Bảng tra metadata (chiều, tần suất, ack, audience) của một message theo `type`, dựng từ {@link messageDefs}. */
export const messageDefByType: ReadonlyMap<string, (typeof messageDefs)[number]> = new Map(
  messageDefs.map((d) => [d.type, d]),
);
