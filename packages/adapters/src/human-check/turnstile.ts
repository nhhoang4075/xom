import type { HumanCheck } from "@xom/core/ports/human-check";

export interface TurnstileOptions {
  secretKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;

export class TurnstileHumanCheck implements HumanCheck {
  private fetchFn: typeof fetch;

  constructor(private opts: TurnstileOptions) {
    this.fetchFn = opts.fetch ?? fetch;
  }

  async verify(token: string): Promise<boolean> {
    if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return false;
    const res = await this.fetchFn(SITEVERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret: this.opts.secretKey, response: token }),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
    });
    if (!res.ok) throw new Error(`Turnstile siteverify responded ${res.status}`);
    const result = (await res.json()) as { success?: unknown };
    return result.success === true;
  }
}
