import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { Db } from "@xom/db";

/** Cấu hình runtime của các use case (TTL, giới hạn, URL), do app nạp từ biến môi trường. */
export interface ServiceConfig {
  /** Origin của apps/web, dùng dựng link (magic link, lời mời). Không có dấu `/` ở cuối. */
  webOrigin: string;
  /** URL gốc WebSocket của apps/world, trả kèm ConnectionToken. */
  worldUrl: string;
  /** Thời gian sống của phiên (RefreshToken), giây. */
  sessionTtlSeconds: number;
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
 * Giá trị mặc định của {@link ServiceConfig} trừ `webOrigin` và `worldUrl` (bắt buộc app tự cung cấp).
 * Phiên 30 ngày, AccessToken 15 phút, magic link 15 phút, 5 link/giờ/địa chỉ và cách nhau ít nhất 60 giây, ConnectionToken 30 giây, tối đa 5 xóm làm chủ.
 */
export const DEFAULT_CONFIG: Omit<ServiceConfig, "webOrigin" | "worldUrl"> = {
  sessionTtlSeconds: 30 * 24 * 3600,
  accessTokenTtlSeconds: 15 * 60,
  magicLinkTtlSeconds: 15 * 60,
  magicLinksPerHour: 5,
  magicLinkCooldownSeconds: 60,
  connectionTokenTtlSeconds: 30,
  maxOwnedSpaces: 5,
};

/**
 * Mọi thứ một use case được phép chạm: DB, đồng hồ, sinh ID, mailer, identity, ký token, cấu hình.
 * Truyền làm tham số đầu tiên (các port ở `packages/core/ports`), không import toàn cục, nên test thay được bằng bản giả.
 */
export interface Deps {
  db: Db;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  identity: IdentityProvider;
  signer: TokenSigner;
  config: ServiceConfig;
}

/** Phần tối thiểu mà world cần để tiêu thụ ConnectionToken (chỉ `db` và `clock`, không kéo theo Nest). */
export type WorldDeps = Pick<Deps, "db" | "clock">;

/** Trả ngày mới bằng `d` cộng `s` giây. */
export const addSeconds = (d: Date, s: number) => new Date(d.getTime() + s * 1000);
