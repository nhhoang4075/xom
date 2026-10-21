/**
 * AccessToken của web (spec/05 §2, `_decisions.md` "Ân hạn khi xoay RefreshToken"): chỉ giữ **trong bộ nhớ** (không localStorage/sessionStorage),
 * lấy bằng `POST /auth/refresh` (cookie `xom_rt`) lúc tải trang, làm mới trước khi hết hạn và khi gặp 401.
 * Một tab chỉ có một lần refresh đang chạy; các tab dùng chung một lần refresh nhờ Web Locks API (`navigator.locks`): lần lượt từng tab, nên không tab nào gửi lại cookie vừa bị xoay. Trình duyệt không có `navigator.locks` thì chỉ gộp trong tab (server còn ân hạn 30 giây).
 */

/** Phần của `AuthResult` mà kho token cần. */
export interface IssuedAccessToken {
  accessToken: string;
  accessTokenExpiresAt: string;
}

/** Hằng số: làm mới trước khi AccessToken hết hạn 60 giây. */
export const REFRESH_BEFORE_EXPIRY_MS = 60_000;
/** Hằng số: tên Web Lock mà mọi tab Xóm cùng xin khi refresh. */
export const REFRESH_LOCK_NAME = "xom:auth-refresh";

/** Những gì {@link AccessTokenStore} cần từ môi trường; test truyền bản giả. */
export interface AccessTokenDeps<R extends IssuedAccessToken> {
  /** Gọi `POST /auth/refresh`; trả kết quả, hoặc `null` khi không còn phiên (401/403) hay lỗi mạng. */
  refresh: () => Promise<R | null>;
  /** `navigator.locks` nếu trình duyệt có; `undefined` thì chỉ gộp trong tab. */
  locks?: Pick<LockManager, "request"> | undefined;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
}

/** Kho AccessToken trong bộ nhớ của một tab, kèm điều phối refresh. */
export class AccessTokenStore<R extends IssuedAccessToken = IssuedAccessToken> {
  private token: string | null = null;
  private inflight: Promise<R | null> | null = null;
  private timer: unknown = null;

  constructor(private deps: AccessTokenDeps<R>) {}

  /** AccessToken hiện có (có thể vừa hết hạn; server trả 401 thì client refresh một lần). */
  get current(): string | null {
    return this.token;
  }

  /** Lưu token vừa nhận (đăng nhập, refresh) và hẹn làm mới {@link REFRESH_BEFORE_EXPIRY_MS} trước khi hết hạn. */
  set(result: IssuedAccessToken): void {
    this.token = result.accessToken;
    this.schedule(Date.parse(result.accessTokenExpiresAt));
  }

  /** Quên token (đăng xuất, hoặc phiên đã mất). */
  clear(): void {
    this.token = null;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }

  /** Chờ lần refresh đang chạy (nếu có) rồi trả token hiện có; request gọi trước khi gắn Bearer. */
  async ready(): Promise<string | null> {
    if (this.inflight) await this.inflight;
    return this.token;
  }

  /**
   * Refresh một lần: mọi lời gọi đồng thời trong tab dùng chung một promise; giữa các tab thì chạy trong Web Lock {@link REFRESH_LOCK_NAME}.
   * Thành công thì lưu token mới; thất bại thì xoá token và trả `null`.
   */
  refresh(): Promise<R | null> {
    this.inflight ??= this.runRefresh().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async runRefresh(): Promise<R | null> {
    const call = async () => {
      try {
        return await this.deps.refresh();
      } catch {
        return null;
      }
    };
    const result = this.deps.locks ? await this.deps.locks.request(REFRESH_LOCK_NAME, call) : await call();
    if (result) this.set(result);
    else this.clear();
    return result;
  }

  private schedule(expiresAtMs: number): void {
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    if (!Number.isFinite(expiresAtMs)) return;
    const delay = Math.max(0, expiresAtMs - REFRESH_BEFORE_EXPIRY_MS - this.deps.now());
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      void this.refresh();
    }, delay);
  }
}
