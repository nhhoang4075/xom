export const GUEST_ACCOUNT_TTL_MS = 24 * 60 * 60 * 1000;

export function guestExpirationAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + GUEST_ACCOUNT_TTL_MS);
}

export function isGuestExpired(guestExpiresAt: Date | null, now: Date): boolean {
  return guestExpiresAt !== null && guestExpiresAt.getTime() <= now.getTime();
}
