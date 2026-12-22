import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createObjectStore, createRecorder, FakeRecorder, wallClock } from "#src/index.ts";
import { testRecorderContract, zoneRecording } from "./recorder-contract.ts";

describe("fake recorder", () => {
  const dir = mkdtempSync(join(tmpdir(), "xom-recorder-"));
  const env = {
    APP_ENV: "test",
    OBJECT_STORE: "disk",
    OBJECT_STORE_DIR: dir,
    OBJECT_STORE_SECRET: "disk-secret-for-tests",
  };
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  testRecorderContract("disk", () => createRecorder(env));

  test("stopping one egress writes only its empty MP4", async () => {
    const recorder = createRecorder(env);
    const store = createObjectStore(env, wallClock);
    const first = zoneRecording.objectKey.replace("003.mp4", "004.mp4");
    const second = zoneRecording.objectKey.replace("003.mp4", "005.mp4");
    const a = await recorder.startZoneRecording({ ...zoneRecording, objectKey: first });
    const b = await recorder.startZoneRecording({ ...zoneRecording, objectKey: second });
    expect(a.egressId).not.toBe(b.egressId);
    expect(await store.head(first)).toBeNull();
    await recorder.stop(a.egressId);
    expect(await store.head(first)).toEqual({ contentType: "video/mp4", sizeBytes: 0 });
    expect(await store.head(second)).toBeNull();
    await recorder.stop(b.egressId);
    expect(await store.head(second)).toEqual({ contentType: "video/mp4", sizeBytes: 0 });
  });

  test("reports a running egress as active and a stopped one as complete", async () => {
    const recorder = createRecorder(env);
    const { egressId } = await recorder.startZoneRecording(zoneRecording);
    expect(await recorder.getEgressStatus(egressId)).toEqual({
      egressId,
      roomName: zoneRecording.mediaRoom,
      kind: "active",
    });
    await recorder.stop(egressId);
    expect(await recorder.getEgressStatus(egressId)).toEqual({
      egressId,
      roomName: zoneRecording.mediaRoom,
      kind: "complete",
      objectKey: zoneRecording.objectKey,
      sizeBytes: 1n,
      durationNs: 1_000_000_000n,
    });
    expect(await recorder.getEgressStatus("EG_unknown")).toEqual({
      egressId: "EG_unknown",
      roomName: "",
      kind: "unsupported",
    });
  });

  test("allows a failed write to be retried", async () => {
    let attempts = 0;
    const recorder = new FakeRecorder({
      async put() {
        if (++attempts === 1) throw new Error("Disk full");
      },
    });
    const { egressId } = await recorder.startZoneRecording(zoneRecording);
    await expect(recorder.stop(egressId)).rejects.toThrow("Disk full");
    await recorder.stop(egressId);
    expect(attempts).toBe(2);
  });
});

describe("LiveKit recorder", () => {
  const calls: { path: string; body: unknown }[] = [];
  const egressId = "EG_test";
  let result: Record<string, unknown>;
  let fail: boolean;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      calls.push({ path: new URL(request.url).pathname, body: await request.json() });
      if (fail) return Response.json({ code: "invalid_argument", msg: "refused" }, { status: 400 });
      return Response.json(result);
    },
  });
  afterAll(() => server.stop(true));
  beforeEach(() => {
    calls.length = 0;
    result = { egressId, status: "EGRESS_STARTING" };
    fail = false;
  });
  const env = {
    APP_ENV: "test",
    WEB_ORIGIN: "https://xom.example.test",
    LIVEKIT_URL: `ws://127.0.0.1:${server.port}`,
    LIVEKIT_API_KEY: "test-key",
    LIVEKIT_API_SECRET: "test-secret".repeat(4),
    OBJECT_STORE: "r2",
    R2_ACCOUNT_ID: "test-account",
    R2_BUCKET: "private",
    R2_ASSETS_BUCKET: "public",
    R2_ACCESS_KEY_ID: "fixture",
    R2_SECRET_ACCESS_KEY: "r2-secret".repeat(4),
  };
  testRecorderContract("LiveKit SDK with local Egress", () => createRecorder(env));

  test("requests one template MP4 in private R2 and stops the returned egress", async () => {
    const recorder = createRecorder(env);
    const started = await recorder.startZoneRecording(zoneRecording);
    expect(started).toEqual({ egressId });
    await recorder.stop(started.egressId);
    expect(calls).toEqual([
      {
        path: "/twirp/livekit.Egress/StartEgress",
        body: {
          roomName: zoneRecording.mediaRoom,
          template: {
            customBaseUrl: `${env.WEB_ORIGIN}/recording-layout?recordingId=${zoneRecording.objectKey.split("/").at(-1)?.slice(0, -4)}`,
          },
          outputs: [
            {
              file: {
                filepath: zoneRecording.objectKey,
                fileType: "MP4",
                disableManifest: true,
              },
              storage: {
                s3: {
                  accessKey: env.R2_ACCESS_KEY_ID,
                  secret: env.R2_SECRET_ACCESS_KEY,
                  bucket: "private",
                  endpoint: "https://test-account.r2.cloudflarestorage.com",
                  forcePathStyle: true,
                  region: "auto",
                },
              },
            },
          ],
        },
      },
      { path: "/twirp/livekit.Egress/StopEgress", body: { egressId } },
    ]);
  });

  test("honours an explicit R2 endpoint", async () => {
    const recorder = createRecorder({ ...env, R2_ENDPOINT: "https://r2.example.test/" });
    result = { egressId, status: "EGRESS_ACTIVE" };
    await recorder.startZoneRecording(zoneRecording);
    expect(calls[0]?.body).toMatchObject({
      outputs: [{ storage: { s3: { endpoint: "https://r2.example.test" } } }],
    });
  });

  test("rejects an empty id, failed start and RPC failures", async () => {
    const recorder = createRecorder(env);
    result = { egressId: "" };
    await expect(recorder.startZoneRecording(zoneRecording)).rejects.toThrow();
    result = { egressId, status: "EGRESS_FAILED" };
    await expect(recorder.startZoneRecording(zoneRecording)).rejects.toThrow();
    fail = true;
    await expect(recorder.startZoneRecording(zoneRecording)).rejects.toThrow();
    await expect(recorder.stop(egressId)).rejects.toThrow();
  });

  test("reads one egress by id for the egress check", async () => {
    const recorder = createRecorder(env);
    const egress = (status: string, fileResults: unknown[] = []) => ({
      items: [{ egressId, roomName: zoneRecording.mediaRoom, status, fileResults }],
    });
    result = egress("EGRESS_COMPLETE", [
      { filename: zoneRecording.objectKey, size: "5", duration: "2000000000" },
    ]);
    expect(await recorder.getEgressStatus(egressId)).toEqual({
      egressId,
      roomName: zoneRecording.mediaRoom,
      kind: "complete",
      objectKey: zoneRecording.objectKey,
      sizeBytes: 5n,
      durationNs: 2_000_000_000n,
    });
    expect(calls).toEqual([{ path: "/twirp/livekit.Egress/ListEgress", body: { egressId } }]);
    result = egress("EGRESS_ACTIVE");
    expect(await recorder.getEgressStatus(egressId)).toMatchObject({ kind: "active" });
    result = egress("EGRESS_ENDING");
    expect(await recorder.getEgressStatus(egressId)).toMatchObject({ kind: "active" });
    result = egress("EGRESS_LIMIT_REACHED");
    expect(await recorder.getEgressStatus(egressId)).toMatchObject({ kind: "failed" });
    result = { items: [] };
    expect(await recorder.getEgressStatus(egressId)).toEqual({ egressId, roomName: "", kind: "unsupported" });
    fail = true;
    await expect(recorder.getEgressStatus(egressId)).rejects.toThrow();
  });

  test("never falls back to a fake with incomplete or unsafe real settings", () => {
    expect(() => createRecorder({})).toThrow("LIVEKIT_URL");
    expect(() => createRecorder({ ...env, LIVEKIT_API_KEY: "" })).toThrow("LIVEKIT_API_KEY");
    expect(() => createRecorder({ ...env, OBJECT_STORE: "disk" })).toThrow("OBJECT_STORE=r2");
    expect(() => createRecorder({ ...env, R2_BUCKET: "" })).toThrow("R2_BUCKET");
    expect(() => createRecorder({ ...env, WEB_ORIGIN: "" })).toThrow("WEB_ORIGIN");
    expect(() => createRecorder({ ...env, R2_BUCKET: "public" })).toThrow("R2_ASSETS_BUCKET");
    expect(() => createRecorder({ ...env, R2_ENDPOINT: "http://example.test" })).toThrow("HTTPS");
    expect(() => createRecorder({ ...env, APP_ENV: "production" })).toThrow("secure LiveKit URL");
    expect(calls).toHaveLength(0);
  });
});
