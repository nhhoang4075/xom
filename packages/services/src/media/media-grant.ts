import {
  canPublishInZone,
  MEDIA_TOKEN_TTL_SECONDS,
  mediaRevokeCutoffMs,
  type ZoneModeName,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { MediaGrant, MediaTokenRequest } from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { addSeconds } from "#src/shared/time.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { users, zones, zoneVisits } = schema;

export interface MediaGrantInput {
  mediaRoom: string;
  userId: string;
  displayName: string;
  zoneMode: ZoneModeName | null;
  onStage: boolean;
}

export async function signMediaGrant(
  deps: Pick<Deps, "clock" | "media">,
  input: MediaGrantInput,
): Promise<MediaGrant> {
  const canPublish = input.zoneMode === null ? true : canPublishInZone(input.zoneMode, input.onStage);
  const { url, token } = await deps.media.signToken({
    mediaRoom: input.mediaRoom,
    identity: input.userId,
    name: input.displayName,
    canPublish,
    canPublishScreenShare: canPublish && input.zoneMode !== null,
    ttlSeconds: MEDIA_TOKEN_TTL_SECONDS,
  });
  return {
    mediaRoom: input.mediaRoom,
    url,
    token,
    expiresAt: addSeconds(deps.clock.now(), MEDIA_TOKEN_TTL_SECONDS).toISOString(),
    canPublish,
  };
}

export interface MediaRemovalInput {
  mediaRoom: string;
  userId: string;
  atMs: number;
}

export async function removeFromMediaRoom(
  deps: Pick<Deps, "media">,
  input: MediaRemovalInput,
): Promise<void> {
  await deps.media.removeParticipant({
    mediaRoom: input.mediaRoom,
    identity: input.userId,
    revokeBeforeMs: mediaRevokeCutoffMs(input.atMs),
  });
}

export async function createMediaToken(
  deps: Pick<Deps, "db" | "clock" | "media">,
  userId: string,
  spaceId: string,
  request: MediaTokenRequest,
): Promise<MediaGrant> {
  await requireMember(deps, spaceId, userId);
  const [kind, ...rest] = request.mediaRoom.split("-");
  const roomId = rest.join("-");
  const [user] = await deps.db
    .select({ displayName: users.displayName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) throw notFound("Không tìm thấy người dùng.");
  const base = { mediaRoom: request.mediaRoom, userId, displayName: user.displayName };

  if (kind === "space") {
    if (roomId !== spaceId) throw new AppError("validation_failed", "Phòng media không thuộc xóm này.");
    return signMediaGrant(deps, { ...base, zoneMode: null, onStage: false });
  }

  const [zone] = await deps.db
    .select({ mode: zones.mode })
    .from(zones)
    .where(and(eq(zones.id, roomId), eq(zones.spaceId, spaceId)))
    .limit(1);
  if (!zone) throw notFound("Không tìm thấy phòng.");
  const [visit] = await deps.db
    .select({ id: zoneVisits.id })
    .from(zoneVisits)
    .where(
      and(
        eq(zoneVisits.userId, userId),
        eq(zoneVisits.spaceId, spaceId),
        eq(zoneVisits.zoneId, roomId),
        isNull(zoneVisits.leftAt),
      ),
    )
    .limit(1);
  if (!visit) throw forbidden("Bạn không ở trong phòng này.");
  // TODO(spec/04 §8): nothing records who is on a stage yet, so a stage zone never grants canPublish here
  return signMediaGrant(deps, { ...base, zoneMode: zone.mode, onStage: false });
}
