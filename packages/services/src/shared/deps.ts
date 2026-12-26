import type { Clock } from "@xom/core/ports/clock";
import type { CollabGateway } from "@xom/core/ports/collab-gateway";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { HumanCheck } from "@xom/core/ports/human-check";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { MediaProvider } from "@xom/core/ports/media";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";
import { ACCESS_TOKEN_TTL_SECONDS } from "@xom/protocol";

/** Cấu hình runtime của các use case (TTL, giới hạn, URL), do app nạp từ biến môi trường. */
export interface ServiceConfig {
  /** Origin của apps/web, dùng dựng link (magic link, lời mời). Không có dấu `/` ở cuối. */
  webOrigin: string;
  /** URL gốc WebSocket của apps/world, trả kèm ConnectionToken. */
  worldUrl: string;
  /** Thời gian sống của phiên (RefreshToken), giây. */
  sessionTtlSeconds: number;
  /**
   * Khoá bí mật (`REFRESH_TOKEN_SECRET`) để suy ra RefreshToken kế tiếp: `next = HMAC-SHA256(khoá, token cũ)` (spec/05 §2, `_decisions.md` "Cách lấy lại token kế tiếp trong ân hạn").
   */
  refreshTokenSecret: string;
  /**
   * Khoá bí mật (`CURSOR_SECRET`) để ký cursor phân trang bằng HMAC-SHA256 (spec/05 §4, `_decisions.md` A9). Riêng với khoá của AccessToken và `refreshTokenSecret`; cursor không hết hạn.
   */
  cursorSecret: string;
  /** Ân hạn (giây) sau `rotated_at`: dùng lại RefreshToken vừa xoay trong khoảng này thì nhận lại đúng token kế tiếp; quá thì thu hồi cả chuỗi. */
  refreshTokenGraceSeconds: number;
  /** Thời gian sống của AccessToken, giây. */
  accessTokenTtlSeconds: number;
  /** Thời gian sống của magic link, giây. */
  magicLinkTtlSeconds: number;
  /**
   * Số magic link tối đa một địa chỉ được xin mỗi giờ; vượt mức thì yêu cầu vẫn trả thành công nhưng không gửi mail.
   */
  magicLinksPerHour: number;
  /**
   * Khoảng chờ tối thiểu (giây) giữa hai magic link của cùng một địa chỉ; xin sớm hơn thì yêu cầu vẫn trả thành công nhưng không gửi mail.
   */
  magicLinkCooldownSeconds: number;
  /** Thời gian sống của ConnectionToken, giây. */
  connectionTokenTtlSeconds: number;
  /** Số xóm tối đa một người được làm chủ (`owner`). */
  maxOwnedSpaces: number;
}

/**
 * Giá trị mặc định của {@link ServiceConfig} trừ `webOrigin`, `worldUrl`, `refreshTokenSecret` và `cursorSecret` (bắt buộc app tự cung cấp).
 * Phiên 30 ngày, ân hạn xoay RefreshToken 30 giây, AccessToken 15 phút, magic link 15 phút, 5 link/giờ/địa chỉ và cách nhau ít nhất 60 giây, ConnectionToken 30 giây, tối đa 5 xóm làm chủ.
 */
export const DEFAULT_CONFIG: Omit<
  ServiceConfig,
  "webOrigin" | "worldUrl" | "refreshTokenSecret" | "cursorSecret"
> = {
  sessionTtlSeconds: 30 * 24 * 3600,
  refreshTokenGraceSeconds: 30,
  accessTokenTtlSeconds: ACCESS_TOKEN_TTL_SECONDS,
  magicLinkTtlSeconds: 15 * 60,
  magicLinksPerHour: 5,
  magicLinkCooldownSeconds: 60,
  connectionTokenTtlSeconds: 30,
  maxOwnedSpaces: 5,
};

/**
 * Mọi thứ một use case được phép chạm: DB, đồng hồ, sinh ID, mailer, identity, ký token, kho file, rate limiter và cấu hình.
 * Truyền làm tham số đầu tiên (các port ở `packages/core/ports`), không import toàn cục, nên test thay được bằng bản giả.
 */
export interface Deps {
  db: Db;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  humanCheck: HumanCheck;
  media: MediaProvider;
  identity: IdentityProvider;
  signer: TokenSigner;
  objectStore: ObjectStore;
  rateLimiter: RateLimiter;
  presenceStore: PresenceStore;
  collab: CollabGateway;
  eventBus: EventBus;
  config: ServiceConfig;
}

/** Phần tối thiểu mà world cần để tiêu thụ ConnectionToken (chỉ `db` và `clock`, không kéo theo Nest). */
export type WorldDeps = Pick<Deps, "db" | "clock">;
