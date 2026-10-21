/**
 * Client-side mirror of one space, fed by server messages. Pure data + methods (no DOM, no socket) so it can be
 * unit tested. The server decides everything; this only stores what it said and smooths positions for drawing.
 */
import { type Avatar, DIRS, type ServerMessage } from "@xom/protocol";

type RtChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

/** Hằng số: khoảng cách giữa hai lần server gửi vị trí (ms), 15 lần/giây; cũng là thời gian lướt giữa hai vị trí. */
export const DELTA_INTERVAL_MS = 1000 / 15;
/** Hằng số: nhảy xa hơn mức này (px) coi là dịch chuyển, vẽ ngay chỗ mới thay vì lướt xuyên tường. */
export const SNAP_DISTANCE_PX = 96;
const MAX_CHAT = 200;

/** Hướng nhìn của avatar: `down`, `left`, `right` hoặc `up`. */
export type Dir = (typeof DIRS)[number];

/** Một avatar như client thấy: thông tin từ server cộng đoạn nội suy để vẽ mượt. */
export interface AvatarView {
  userId: string;
  /** Số nguyên nhỏ world gán cho avatar trong xóm này (khoá của `avatars:delta`). */
  shortId: number;
  handle: string;
  displayName: string;
  /** Trạng thái: `online`, `away`, `busy` hoặc `offline`. */
  presence: string;
  /** Phòng (zone) avatar đang đứng, `null` nếu ngoài mọi phòng. */
  zoneId: string | null;
  dir: Dir;
  /** Avatar đang đi hay đứng yên. */
  moving: boolean;
  /** Đoạn nội suy: lướt từ (fromX, fromY) tới (toX, toY) trong `DELTA_INTERVAL_MS` bắt đầu tại `t0` (toạ độ px, `t0` là giờ cục bộ ms). */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t0: number;
}

/** Một phòng (zone) như client thấy, cập nhật từ `space:snapshot`, `zone:locked`, `zone:unlocked`, `zone:configured`. */
export interface ZoneView {
  zoneId: string;
  /** Khoá zone trên bản đồ Tiled, dùng để ghép với hình vẽ. */
  mapKey: string;
  name: string;
  /** `open` (công khai) hoặc `private` (riêng tư). */
  privacy: string;
  /** Chế độ phòng: `talk`, `quiet` hoặc `stage`. */
  mode: string;
  /** Phòng đang bị khoá phòng (người ngoài phải xin vào). */
  locked: boolean;
  /** userId người đã khoá, hoặc `null`. */
  lockedBy: string | null;
}

/** Một lời xin vào đang chờ mà mình (người trong phòng) có thể trả lời. */
export interface KnockView {
  zoneId: string;
  userId: string;
  displayName: string;
  /** Hết hạn lúc nào (epoch ms giờ server). */
  expiresAt: number;
}

/** Lần mình bị chặn ở cửa phòng khoá: `canKnock` cho biết có xin vào được không; `at` là giờ cục bộ (ms) để ẩn gợi ý sau vài giây. */
export interface BlockedView {
  zoneId: string;
  canKnock: boolean;
  at: number;
}

/** Lời xin vào của chính mình và kết quả: `pending` (chờ), `accepted` (được vào), `declined` (từ chối), `expired` (hết 60 giây), `cancelled` (đã huỷ). */
export type MyKnock = {
  zoneId: string;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
};

/** Message `message:rejected` gần nhất: `refType` là loại message bị từ chối, `code` là lý do (ví dụ `rate_limited`). */
export interface RejectedView {
  refType: string;
  code: string;
  detail?: string | undefined;
  retryAfterMs?: number | undefined;
}

/** Kết quả của {@link WorldModel.apply} để giao diện biết có cần vẽ lại danh sách không: `none` (không đổi), `positions` (chỉ vị trí, canvas tự vẽ), `state` (danh sách/trạng thái đổi). */
export type Change = "none" | "positions" | "state";

/** Lấy hướng nhìn từ 2 bit thấp của trạng thái trong `avatars:delta` (bit 4 là cờ đang đi). */
export function dirFromState(state: number): Dir {
  return DIRS[state & 3] ?? "down";
}

/** Vị trí đang vẽ của avatar lúc `now`: lướt tuyến tính giữa hai vị trí server gần nhất. */
export function positionAt(a: AvatarView, now: number): { x: number; y: number } {
  const k = Math.min(1, Math.max(0, (now - a.t0) / DELTA_INTERVAL_MS));
  return { x: a.fromX + (a.toX - a.fromX) * k, y: a.fromY + (a.toY - a.fromY) * k };
}

/** Hướng đoạn lướt của avatar về vị trí server mới (x, y), bắt đầu từ chỗ đang vẽ; nhảy quá `SNAP_DISTANCE_PX` thì đặt ngay. */
export function retarget(a: AvatarView, x: number, y: number, now: number): void {
  const cur = positionAt(a, now);
  const far = Math.hypot(x - cur.x, y - cur.y) > SNAP_DISTANCE_PX;
  a.fromX = far ? x : cur.x;
  a.fromY = far ? y : cur.y;
  a.toX = x;
  a.toY = y;
  a.t0 = now;
}

function viewOf(av: Avatar, now: number): AvatarView {
  return {
    userId: av.userId,
    shortId: av.shortId,
    handle: av.handle,
    displayName: av.displayName,
    presence: av.presence.state,
    zoneId: av.zoneId,
    dir: av.dir,
    moving: av.moving,
    fromX: av.x,
    fromY: av.y,
    toX: av.x,
    toY: av.y,
    t0: now,
  };
}

/**
 * Bản sao phía client của một xóm, được cấp bởi các message server. Dữ liệu thuần (không DOM, không socket) nên test được.
 * Server quyết định mọi thứ; lớp này chỉ lưu những gì server nói và làm mượt vị trí để vẽ.
 */
export class WorldModel {
  /** userId của mình (từ `space:snapshot`). */
  selfUserId = "";
  /** `shortId` avatar của mình; -1 khi chưa vào. */
  selfShortId = -1;
  /** Vai trò của mình trong xóm (`owner`, `admin`, `member`, `guest`). */
  role = "";
  /** Đã nhận `space:snapshot` đầu tiên chưa. */
  ready = false;
  /** Mọi avatar đang có mặt, khoá là `shortId`. */
  readonly avatars = new Map<number, AvatarView>();
  /** Mọi phòng (zone) của xóm, khoá là `zoneId`. */
  readonly zones = new Map<string, ZoneView>();
  /** Tin chat cả xóm và phòng đã nhận (tối đa 200 tin gần nhất). */
  chat: RtChatMessage[] = [];
  /** Các lời xin vào đang chờ mình trả lời (mình đang ở trong phòng đó). */
  knocks: KnockView[] = [];
  /** Lần bị chặn ở cửa phòng khoá gần nhất, hoặc `null`. */
  blocked: BlockedView | null = null;
  /** Lời xin vào của chính mình, hoặc `null`. */
  myKnock: MyKnock | null = null;
  /** Message bị server từ chối gần nhất, hoặc `null`. */
  lastRejected: RejectedView | null = null;
  /** `seq` `avatar:move` cuối cùng server đã xử lý (từ snapshot). */
  lastSeq = 0;

  /** Avatar của chính mình, `undefined` khi chưa vào. */
  get self(): AvatarView | undefined {
    return this.avatars.get(this.selfShortId);
  }

  /** Id phòng mình đang đứng, `null` nếu ngoài mọi phòng. */
  get selfZoneId(): string | null {
    return this.self?.zoneId ?? null;
  }

  /** Tìm avatar theo userId. */
  byUser(userId: string): AvatarView | undefined {
    for (const a of this.avatars.values()) if (a.userId === userId) return a;
    return undefined;
  }

  /** Áp một message server đã giải mã vào mô hình và cho biết thay đổi gì ({@link Change}). `now` là giờ cục bộ (ms), chỉ dùng để tính đoạn lướt. */
  apply(msg: ServerMessage, now: number): Change {
    switch (msg.type) {
      case "space:snapshot": {
        this.selfUserId = msg.self.userId;
        this.selfShortId = msg.self.shortId;
        this.role = msg.self.role;
        this.lastSeq = msg.self.lastSeq;
        this.avatars.clear();
        for (const av of msg.avatars) this.avatars.set(av.shortId, viewOf(av, now));
        this.zones.clear();
        for (const z of msg.zones) this.zones.set(z.zoneId, { ...z });
        this.knocks = [];
        this.blocked = null;
        this.myKnock = null;
        this.ready = true;
        return "state";
      }
      case "avatars:delta": {
        for (const [shortId, x, y, state] of msg.avatars) {
          const a = this.avatars.get(shortId);
          if (!a) continue;
          retarget(a, x, y, now);
          a.dir = dirFromState(state);
          a.moving = (state & 4) !== 0;
        }
        return "positions";
      }
      case "avatar:joined": {
        this.avatars.set(msg.avatar.shortId, viewOf(msg.avatar, now));
        return "state";
      }
      case "avatar:left": {
        this.avatars.delete(msg.shortId);
        return "state";
      }
      case "presence:changed": {
        const a = this.byUser(msg.userId);
        if (a) a.presence = msg.presence.state;
        return "state";
      }
      case "zone:entered": {
        const a = this.byUser(msg.userId);
        if (a) a.zoneId = msg.zoneId;
        if (msg.userId === this.selfUserId) {
          this.blocked = null;
          if (this.myKnock?.zoneId === msg.zoneId) this.myKnock = null;
          const pending = msg.context?.pendingKnockUserIds ?? [];
          for (const userId of pending) {
            if (!this.knocks.some((k) => k.zoneId === msg.zoneId && k.userId === userId))
              this.knocks.push({
                zoneId: msg.zoneId,
                userId,
                displayName: this.byUser(userId)?.displayName ?? "Một người",
                expiresAt: msg.t + 60_000,
              });
          }
        }
        return "state";
      }
      case "zone:left": {
        const a = this.byUser(msg.userId);
        if (a && a.zoneId === msg.zoneId) a.zoneId = null;
        if (msg.userId === this.selfUserId) this.knocks = [];
        return "state";
      }
      case "zone:locked": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.locked = true;
          z.lockedBy = msg.byUserId;
        }
        return "state";
      }
      case "zone:unlocked": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.locked = false;
          z.lockedBy = null;
        }
        return "state";
      }
      case "zone:configured": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.name = msg.name;
          z.privacy = msg.privacy;
          z.mode = msg.mode;
        }
        return "state";
      }
      case "zone:blocked": {
        this.blocked = { zoneId: msg.zoneId, canKnock: msg.canKnock, at: now };
        return "state";
      }
      case "zone:knocked": {
        if (msg.userId === this.selfUserId) {
          this.myKnock = { zoneId: msg.zoneId, status: "pending" };
        } else if (!this.knocks.some((k) => k.zoneId === msg.zoneId && k.userId === msg.userId)) {
          this.knocks.push({
            zoneId: msg.zoneId,
            userId: msg.userId,
            displayName: msg.displayName,
            expiresAt: msg.expiresAt,
          });
        }
        return "state";
      }
      case "zone:knock_answered": {
        this.knocks = this.knocks.filter((k) => !(k.zoneId === msg.zoneId && k.userId === msg.userId));
        if (msg.userId === this.selfUserId && this.myKnock?.zoneId === msg.zoneId)
          this.myKnock = { zoneId: msg.zoneId, status: msg.outcome };
        return "state";
      }
      case "chat:message": {
        this.pushChat(msg.chatMessage);
        return "state";
      }
      case "chat:history": {
        for (const m of msg.chatMessages) this.pushChat(m);
        return "state";
      }
      case "chat:removed": {
        this.chat = this.chat.filter((m) => m.chatMessageId !== msg.chatMessageId);
        return "state";
      }
      case "message:rejected": {
        this.lastRejected = {
          refType: msg.refType,
          code: msg.code,
          detail: msg.detail,
          retryAfterMs: msg.retryAfterMs,
        };
        return "state";
      }
      default:
        return "none";
    }
  }

  private pushChat(m: RtChatMessage): void {
    if (this.chat.some((c) => c.chatMessageId === m.chatMessageId)) return;
    this.chat.push(m);
    if (this.chat.length > MAX_CHAT) this.chat = this.chat.slice(-MAX_CHAT);
  }
}
