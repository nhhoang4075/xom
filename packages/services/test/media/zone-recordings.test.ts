import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import { RECORDING_MAX_MS } from "@xom/protocol/realtime";
import { eq } from "drizzle-orm";
import {
  cancelPendingRecording,
  failRecordingStart,
  finishRecordingEgress,
  insertPendingRecording,
  listLiveRecordings,
  loadPlacedRecorders,
  loadRecorderItem,
  markRecordingStarted,
  markRecordingStopped,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("media_zone_recordings");

const T0 = new Date("2026-12-13T08:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

async function setup(label: string, zoneKey = "meeting-a") {
  const ownerId = await makeUser(deps.db, label);
  const spaceId = await makeSpace(deps.db, ownerId);
  const zoneId = deps.ids.uuid();
  await deps.db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, zoneKey, name: zoneKey === "meeting-b" ? "Phòng họp B" : "Phòng họp A" });
  await deps.db
    .insert(schema.items)
    .values([
      {
        itemKey: "recorder",
        kind: "furniture",
        function: "recorder",
        name: "Máy quay",
        footprintW: 1,
        footprintH: 1,
      },
      {
        itemKey: "whiteboard",
        kind: "furniture",
        function: "whiteboard",
        name: "Bảng trắng",
        footprintW: 1,
        footprintH: 1,
      },
    ])
    .onConflictDoNothing();
  const spaceItemId = deps.ids.uuid();
  await deps.db
    .insert(schema.spaceItems)
    .values({ id: spaceItemId, spaceId, itemKey: "recorder", zoneId, tx: 2, ty: 2 });
  return { ownerId, spaceId, zoneId, spaceItemId };
}

async function pendingRecording(label: string) {
  const s = await setup(label);
  const id = deps.ids.uuid();
  await insertPendingRecording(deps, {
    id,
    spaceId: s.spaceId,
    zoneId: s.zoneId,
    spaceItemId: s.spaceItemId,
    startedBy: s.ownerId,
    objectKey: `spaces/${s.spaceId}/recordings/${id}.mp4`,
  });
  return { ...s, id };
}

async function recording(label: string) {
  const r = await pendingRecording(label);
  const egressId = `EG_${r.id}`;
  await markRecordingStarted(deps, { id: r.id, egressId, startedAt: at(0) });
  return { ...r, egressId };
}

async function processing(label: string, reason: "stopped" | "emptied" | "time_limit" = "stopped") {
  const r = await recording(label);
  await markRecordingStopped(deps, { id: r.id, endedAt: at(60_000), reason });
  return r;
}

const rowOf = async (id: string) => {
  const [row] = await deps.db.select().from(schema.recordings).where(eq(schema.recordings.id, id));
  return row;
};

describe("loadRecorderItem", () => {
  test("loads placed recorders as snapshot SpaceItems", async () => {
    const s = await setup("snapshot", "meeting-b");
    const builtinId = deps.ids.uuid();
    await deps.db.insert(schema.spaceItems).values({
      id: builtinId,
      spaceId: s.spaceId,
      itemKey: "recorder",
      zoneId: s.zoneId,
      tx: 16,
      ty: 5,
      dir: "down",
      builtin: true,
      templateObjectKey: "meeting-b-recorder",
    });

    const loaded = await loadPlacedRecorders(deps, s.spaceId);
    expect(loaded.map((item) => item.spaceItemId)).toEqual([s.spaceItemId, builtinId]);
    expect(loaded).toContainEqual({
      spaceItemId: builtinId,
      itemKey: "recorder",
      function: "recorder",
      tx: 16,
      ty: 5,
      dir: "down",
      zoneId: s.zoneId,
      stored: false,
      level: 1,
      builtin: true,
      placedBy: null,
      state: null,
    });
  });

  test("returns the zone of a placed recorder, and nothing for other items, spaces or stored items", async () => {
    const s = await setup("item");
    expect(await loadRecorderItem(deps, { ...s, userId: s.ownerId, at: T0 })).toEqual({
      zoneId: s.zoneId,
      isLiveMeetupHost: false,
    });

    const boardId = deps.ids.uuid();
    await deps.db
      .insert(schema.spaceItems)
      .values({ id: boardId, spaceId: s.spaceId, itemKey: "whiteboard", zoneId: s.zoneId, tx: 3, ty: 3 });
    expect(
      await loadRecorderItem(deps, { spaceId: s.spaceId, spaceItemId: boardId, userId: s.ownerId, at: T0 }),
    ).toBeNull();

    const other = await setup("item_other");
    expect(
      await loadRecorderItem(deps, {
        spaceId: other.spaceId,
        spaceItemId: s.spaceItemId,
        userId: s.ownerId,
        at: T0,
      }),
    ).toBeNull();
    expect(
      await loadRecorderItem(deps, {
        spaceId: s.spaceId,
        spaceItemId: deps.ids.uuid(),
        userId: s.ownerId,
        at: T0,
      }),
    ).toBeNull();

    await deps.db
      .update(schema.spaceItems)
      .set({ zoneId: null, tx: null, ty: null, storedAt: T0 })
      .where(eq(schema.spaceItems.id, s.spaceItemId));
    expect(await loadRecorderItem(deps, { ...s, userId: s.ownerId, at: T0 })).toBeNull();
  });

  test("a member is the host only for a live, nonrecurring, uncancelled event of that zone they host", async () => {
    const s = await setup("host");
    const host = await makeUser(deps.db, "host");
    const meetup = (over: Partial<typeof schema.meetups.$inferInsert>) =>
      deps.db.insert(schema.meetups).values({
        spaceId: s.spaceId,
        zoneId: s.zoneId,
        hostId: host,
        title: "Họp nhóm",
        startsAt: at(-60_000),
        endsAt: at(60_000),
        ...over,
      });
    const ask = () => loadRecorderItem(deps, { ...s, userId: host, at: T0 });

    expect((await ask())?.isLiveMeetupHost).toBe(false);
    await meetup({ startsAt: at(60_000), endsAt: at(120_000) });
    await meetup({ startsAt: at(-120_000), endsAt: T0 });
    await meetup({ cancelledAt: T0 });
    await meetup({ hostId: s.ownerId });
    await meetup({ zoneId: null });
    await meetup({ rrule: "FREQ=WEEKLY" });
    expect((await ask())?.isLiveMeetupHost).toBe(false);

    await meetup({});
    expect((await ask())?.isLiveMeetupHost).toBe(true);
  });
});

describe("recording rows (spec/04 §11a, spec/06 recordings)", () => {
  test("a pending row, then cancelled with its reason and no ended_at", async () => {
    const r = await pendingRecording("cancel");
    expect(await rowOf(r.id)).toMatchObject({ status: "pending", startedBy: r.ownerId, endedAt: null });
    expect(await cancelPendingRecording(deps, { id: r.id, reason: "expired" })).toBe(true);
    expect(await rowOf(r.id)).toMatchObject({ status: "cancelled", endReason: "expired", endedAt: null });
    expect(await cancelPendingRecording(deps, { id: r.id, reason: "declined" })).toBe(false);
    expect((await rowOf(r.id))?.endReason).toBe("expired");
  });

  test("at most one live recording per recorder", async () => {
    const r = await pendingRecording("one_live");
    const second = deps.ids.uuid();
    const insert = () =>
      insertPendingRecording(deps, {
        id: second,
        spaceId: r.spaceId,
        zoneId: r.zoneId,
        spaceItemId: r.spaceItemId,
        startedBy: r.ownerId,
        objectKey: `spaces/${r.spaceId}/recordings/${second}.mp4`,
      });
    await expect(insert()).rejects.toThrow();
    await cancelPendingRecording(deps, { id: r.id, reason: "declined" });
    await insert();
    expect((await rowOf(second))?.status).toBe("pending");
  });

  test("an egress that does not start gives failed with end_reason failed and no ended_at", async () => {
    const r = await pendingRecording("fail_start");
    expect(await failRecordingStart(deps, { id: r.id })).toBe(true);
    expect(await rowOf(r.id)).toMatchObject({ status: "failed", endReason: "failed", endedAt: null });
  });

  test("starting stores status, started_at and the egress id", async () => {
    const r = await pendingRecording("start");
    expect(await markRecordingStarted(deps, { id: r.id, egressId: "EG_1", startedAt: at(5) })).toBe(true);
    expect(await rowOf(r.id)).toMatchObject({ status: "recording", egressId: "EG_1", startedAt: at(5) });
    expect(await markRecordingStarted(deps, { id: r.id, egressId: "EG_2", startedAt: at(9) })).toBe(false);
    expect((await rowOf(r.id))?.egressId).toBe("EG_1");
  });

  test("stopping moves recording to processing once, with ended_at and the end reason", async () => {
    const r = await recording("stop");
    expect(await markRecordingStopped(deps, { id: r.id, endedAt: at(1000), reason: "emptied" })).toEqual({
      applied: true,
    });
    expect(await rowOf(r.id)).toMatchObject({
      status: "processing",
      endReason: "emptied",
      endedAt: at(1000),
    });
    expect(await markRecordingStopped(deps, { id: r.id, endedAt: at(2000), reason: "stopped" })).toEqual({
      applied: false,
      endReason: "emptied",
    });
  });

  test("lists the pending and recording rows only", async () => {
    const p = await pendingRecording("live_p");
    const rec = await recording("live_r");
    const done = await processing("live_d");
    const ids = (await listLiveRecordings(deps)).map((x) => x.id);
    expect(ids).toContain(p.id);
    expect(ids).toContain(rec.id);
    expect(ids).not.toContain(done.id);
    expect((await listLiveRecordings(deps)).find((x) => x.id === rec.id)).toMatchObject({
      status: "recording",
      egressId: rec.egressId,
    });
  });
});

describe("finishRecordingEgress (spec/04 §11a Finished and Provider limit)", () => {
  const report = (
    r: { id: string; egressId: string },
    over: Partial<Parameters<typeof finishRecordingEgress>[1]> = {},
  ) => ({
    recordingId: r.id,
    egressId: r.egressId,
    outcome: "complete" as const,
    sizeBytes: 5_000_000,
    durationMs: 61_000,
    at: at(90_000),
    ...over,
  });

  test("complete after a stop makes the file ready and keeps the stop reason", async () => {
    const r = await processing("fin_complete", "time_limit");
    expect(await finishRecordingEgress(deps, report(r))).toMatchObject({
      kind: "finished",
      status: "ready",
      endedByProvider: false,
      endReason: "time_limit",
    });
    expect(await rowOf(r.id)).toMatchObject({
      status: "ready",
      sizeBytes: 5_000_000,
      durationMs: 61_000,
      endReason: "time_limit",
      endedAt: at(60_000),
    });
    expect((await finishRecordingEgress(deps, report(r))).kind).toBe("ignored");
  });

  test("complete or limit_reached without size or duration is failed", async () => {
    for (const outcome of ["complete", "limit_reached"] as const) {
      const r = await processing(`fin_nosize_${outcome}`);
      await finishRecordingEgress(deps, report(r, { outcome, sizeBytes: null, durationMs: 1000 }));
      expect((await rowOf(r.id))?.status).toBe("failed");
      const s = await processing(`fin_nodur_${outcome}`);
      await finishRecordingEgress(deps, report(s, { outcome, durationMs: null }));
      expect((await rowOf(s.id))?.status).toBe("failed");
    }
  });

  test("a duration over 2 hours cannot be stored and is failed", async () => {
    const r = await processing("fin_too_long");
    await finishRecordingEgress(deps, report(r, { durationMs: RECORDING_MAX_MS + 1 }));
    expect((await rowOf(r.id))?.status).toBe("failed");
  });

  test("failed after a stop keeps the stop reason", async () => {
    const r = await processing("fin_failed_processing");
    expect(
      await finishRecordingEgress(deps, report(r, { outcome: "failed", sizeBytes: null, durationMs: null })),
    ).toMatchObject({ kind: "finished", status: "failed", endedByProvider: false, endReason: "stopped" });
    expect(await rowOf(r.id)).toMatchObject({ status: "failed", endReason: "stopped" });
  });

  test("limit_reached while recording keeps the file as ready with end_reason limit_reached", async () => {
    const r = await recording("fin_limit");
    expect(await finishRecordingEgress(deps, report(r, { outcome: "limit_reached" }))).toMatchObject({
      kind: "finished",
      status: "ready",
      endedByProvider: true,
      endReason: "limit_reached",
      spaceItemId: r.spaceItemId,
      zoneId: r.zoneId,
      spaceId: r.spaceId,
    });
    expect(await rowOf(r.id)).toMatchObject({
      status: "ready",
      endReason: "limit_reached",
      endedAt: at(90_000),
      sizeBytes: 5_000_000,
      durationMs: 61_000,
    });
  });

  test("limit_reached after World already stopped keeps World's reason", async () => {
    const r = await processing("fin_limit_after_stop", "emptied");
    expect(await finishRecordingEgress(deps, report(r, { outcome: "limit_reached" }))).toMatchObject({
      status: "ready",
      endedByProvider: false,
      endReason: "emptied",
    });
    expect((await rowOf(r.id))?.endReason).toBe("emptied");
  });

  test("a failed egress while recording ends the recording as failed", async () => {
    const r = await recording("fin_failed_recording");
    expect(
      await finishRecordingEgress(deps, report(r, { outcome: "failed", sizeBytes: null, durationMs: null })),
    ).toMatchObject({ kind: "finished", status: "failed", endedByProvider: true, endReason: "failed" });
    expect(await rowOf(r.id)).toMatchObject({ status: "failed", endReason: "failed", endedAt: at(90_000) });
  });

  test("complete while still recording, an unknown egress and a terminal row are ignored", async () => {
    const r = await recording("fin_ignored");
    expect(await finishRecordingEgress(deps, report(r))).toEqual({ kind: "ignored", status: "recording" });
    expect((await rowOf(r.id))?.status).toBe("recording");
    expect(await finishRecordingEgress(deps, report({ id: r.id, egressId: "EG_other" }))).toMatchObject({
      kind: "ignored",
    });
    expect(await finishRecordingEgress(deps, report({ id: deps.ids.uuid(), egressId: r.egressId }))).toEqual({
      kind: "ignored",
      status: null,
    });
    const p = await pendingRecording("fin_pending");
    expect((await finishRecordingEgress(deps, report({ id: p.id, egressId: "EG_x" }))).kind).toBe("ignored");
  });
});
