export interface IssuedAccessToken {
  accessToken: string;
  accessTokenExpiresAt: string;
}

export const REFRESH_BEFORE_EXPIRY_MS = 60_000;
export const REFRESH_LOCK_NAME = "xom:auth-refresh";

export interface AccessTokenDeps<R extends IssuedAccessToken> {
  refresh: () => Promise<R | null>;
  locks?: Pick<LockManager, "request"> | undefined;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
}

export class AccessTokenStore<R extends IssuedAccessToken = IssuedAccessToken> {
  private token: string | null = null;
  private inflight: Promise<R | null> | null = null;
  private timer: unknown = null;
  private settled = false;

  constructor(private deps: AccessTokenDeps<R>) {}

  get current(): string | null {
    return this.token;
  }

  set(result: IssuedAccessToken): void {
    this.settled = true;
    this.token = result.accessToken;
    this.schedule(Date.parse(result.accessTokenExpiresAt));
  }

  clear(): void {
    this.settled = true;
    this.token = null;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
  }

  async ready(): Promise<string | null> {
    if (this.inflight) await this.inflight;
    else if (!this.settled) await this.refresh();
    return this.token;
  }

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
