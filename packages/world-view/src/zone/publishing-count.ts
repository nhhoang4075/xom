import type { AvatarSnapshot } from "#src/scene-input.ts";

export function publishingCountInZone(
  zoneId: string,
  avatars: Iterable<Pick<AvatarSnapshot, "publishing" | "zoneId">>,
): number {
  let count = 0;
  for (const avatar of avatars) if (avatar.zoneId === zoneId && avatar.publishing) count += 1;
  return count;
}
