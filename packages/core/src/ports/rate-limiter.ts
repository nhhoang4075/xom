export type RateLimitRequest = {
  key: string;
  policyName: string;
  limit: number;
  windowSeconds: number;
  cost?: number;
};

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  retryAfterMs: number;
  policyHeader: string;
  limitHeader: string;
};

export interface RateLimiter {
  consume(req: RateLimitRequest): Promise<RateLimitResult>;
}
