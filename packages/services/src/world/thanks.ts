import {
  dayIndex,
  dayStart,
  isNewAccount,
  THANKS_COPRESENCE_WINDOW_MS,
  thanksCapReached,
  thanksCoPresence,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { stableBusEventId } from "#src/shared/stable-bus-event-id.ts";
import { getUserSettings } from "#src/users/settings.ts";

const { thanks, users, zoneVisits, spaceMembers, spaceBans, files } = schema;

export async function sendThanks(
  deps: Pick<Deps, "db">,
  input: {
    spaceId: string;
    fromUserId: string;
    toUserId: string;
    fileId?: string;
    clientMsgId: string;
    at: number;
    currentZone?: (userId: string) => string | null;
  },
) {
  const { spaceId, fromUserId, toUserId, at } = input;
  if (fromUserId === toUserId) return { error: "forbidden" } as const;
  const id = await stableBusEventId(fromUserId, `thanks:${input.clientMsgId}`);
  const [giverSettings, receiverSettings] = await Promise.all([
    getUserSettings(deps, fromUserId, at),
    getUserSettings(deps, toUserId, at),
  ]);
  return deps.db.transaction(async (tx) => {
    const ids = [fromUserId, toUserId].sort();
    const people = await tx
      .select()
      .from(users)
      .where(inArray(users.id, ids))
      .orderBy(users.id)
      .for("update");
    const receiver = people.find((p) => p.id === toUserId);
    if (!receiver || people.length !== 2 || people.some((p) => p.deletedAt || p.deletionRequestedAt))
      return { error: "forbidden" } as const;
    const [existing] = await tx.select().from(thanks).where(eq(thanks.id, id));
    if (existing) {
      if (
        existing.fromUserId !== fromUserId ||
        existing.toUserId !== toUserId ||
        existing.spaceId !== spaceId ||
        existing.fileId !== (input.fileId ?? null)
      )
        return { error: "conflict" } as const;
      return { id, zoneId: existing.zoneId, replay: true } as const;
    }
    const members = await tx
      .select()
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.userId, ids)));
    if (members.length !== 2 || members.some((m) => m.role === "guest"))
      return { error: "forbidden" } as const;
    const bans = await tx
      .select()
      .from(spaceBans)
      .where(and(eq(spaceBans.spaceId, spaceId), inArray(spaceBans.userId, ids)));
    if (bans.length) return { error: "forbidden" } as const;
    if (input.fileId) {
      const [file] = await tx
        .select()
        .from(files)
        .where(
          and(
            eq(files.id, input.fileId),
            eq(files.spaceId, spaceId),
            eq(files.uploadedBy, toUserId),
            isNull(files.zoneId),
            isNotNull(files.completedAt),
            isNull(files.deletedAt),
          ),
        );
      if (!file) return { error: "forbidden" } as const;
    }
    const start = at - THANKS_COPRESENCE_WINDOW_MS;
    const visits = await tx
      .select()
      .from(zoneVisits)
      .where(
        and(
          eq(zoneVisits.spaceId, spaceId),
          inArray(zoneVisits.userId, ids),
          or(isNull(zoneVisits.leftAt), gte(zoneVisits.leftAt, new Date(start))),
          lt(zoneVisits.enteredAt, new Date(at + 1)),
        ),
      );
    const intervals = (userId: string) =>
      visits
        .filter((v) => v.userId === userId)
        .map((v) => ({
          zoneId: v.zoneId,
          enteredAt: v.enteredAt.getTime(),
          leftAt:
            v.leftAt?.getTime() ?? (input.currentZone?.(userId) === v.zoneId ? at : v.lastSeenAt.getTime()),
        }));
    const zoneId = thanksCoPresence(intervals(fromUserId), intervals(toUserId), at);
    if (!zoneId) return { error: "forbidden" } as const;
    const bounds = (tz: string) => {
      const d = dayIndex(at, tz);
      return [new Date(dayStart(d, tz)), new Date(dayStart(d + 1, tz))] as const;
    };
    const [gs, ge] = bounds(giverSettings.timeZone);
    const [rs, re] = bounds(receiverSettings.timeZone);
    const given = await tx
      .select({ to: thanks.toUserId })
      .from(thanks)
      .where(and(eq(thanks.fromUserId, fromUserId), gte(thanks.createdAt, gs), lt(thanks.createdAt, ge)));
    const received = await tx
      .select({ id: thanks.id })
      .from(thanks)
      .where(and(eq(thanks.toUserId, toUserId), gte(thanks.createdAt, rs), lt(thanks.createdAt, re)));
    if (
      thanksCapReached(
        given.length,
        given.filter((g) => g.to === toUserId).length,
        received.length,
        isNewAccount(receiver.createdAt.getTime(), at),
      )
    )
      return { error: "cap_reached" } as const;
    await tx.insert(thanks).values({
      id,
      spaceId,
      fromUserId,
      toUserId,
      fileId: input.fileId ?? null,
      createdAt: new Date(at),
      zoneId,
      busPending: true,
    });
    return { id, zoneId, replay: false } as const;
  });
}

export async function listPendingThanksEvents(
  deps: Pick<Deps, "db">,
  limit: number,
): Promise<Extract<BusEvent, { type: "thanks.sent" }>[]> {
  const rows = await deps.db
    .select()
    .from(thanks)
    .where(eq(thanks.busPending, true))
    .orderBy(thanks.createdAt, thanks.id)
    .limit(limit);
  return Promise.all(
    rows.map(async (row) => ({
      busEventId: await stableBusEventId(row.id, `thanks.sent:${row.id}`),
      type: "thanks.sent",
      v: 1,
      t: row.createdAt.getTime(),
      spaceId: row.spaceId,
      data: {
        thanksId: row.id,
        fromUserId: row.fromUserId,
        toUserId: row.toUserId,
        fileId: row.fileId,
        zoneId: row.zoneId,
      },
    })),
  );
}

export async function markThanksEventsPublished(deps: Pick<Deps, "db">, ids: string[]) {
  if (ids.length) await deps.db.update(thanks).set({ busPending: false }).where(inArray(thanks.id, ids));
}
