import { describe, expect, spyOn, test } from "bun:test";
import { FAKE_MEDIA_URL } from "@xom/adapters/media/fake";
import {
  createFakeMediaClientFactory,
  type FakeMediaClient,
  type FakeMediaClientOptions,
} from "@xom/adapters/media/fake-client";
import { DEFAULT_DEVICE_SETTINGS, type DeviceSettings, type ServerMessage, TILE_PX } from "@xom/protocol";
import { mediaKeyAction } from "#src/lib/media/media-keys.ts";
import { MediaSession } from "#src/lib/media/session.ts";

const SPACE = "space-s1";
const ZONE = "zone-z1";
const MIN = 60_000;

type Point = { x: number; y: number };

function grant(
  mediaRoom: string,
  zoneId: string | null,
  expiresAt: number,
  canPublish = true,
  token = `tok-${mediaRoom}`,
): ServerMessage {
  return {
    type: "media:granted",
    mediaRoom,
    zoneId,
    url: FAKE_MEDIA_URL,
    token,
    expiresAt,
    canPublish,
  } as ServerMessage;
}

function revoked(mediaRoom: string): ServerMessage {
  return { type: "media:revoked", mediaRoom, reason: "left_zone", t: 0 } as ServerMessage;
}

const snapshotMsg = { type: "space:snapshot" } as unknown as ServerMessage;

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

function setup(options: { settings?: Partial<DeviceSettings>; clientOptions?: FakeMediaClientOptions } = {}) {
  const positions = new Map<string, Point>();
  const others = new Map<string, Point & { zoneId: string | null; publishing: boolean }>([
    ["lobby-mate", { x: TILE_PX, y: 0, zoneId: null, publishing: true }],
    ["zone-mate", { x: 100 * TILE_PX, y: 0, zoneId: "z1", publishing: true }],
  ]);
  const recording = new Set<string>();
  let visible = true;
  let self: Point | null = { x: 0, y: 0 };
  let selfZoneId: string | null = null;
  let now = 1_000_000;
  const sent: string[] = [];
  const published: boolean[] = [];
  const clientOptions = { ...options.clientOptions };
  const { factory, clients } = createFakeMediaClientFactory(clientOptions);
  const settings: DeviceSettings = { ...DEFAULT_DEVICE_SETTINGS, meetingVolume: 100, ...options.settings };
  const session = new MediaSession({
    world: {
      selfZoneId: () => selfZoneId,
      selfPosition: () => self,
      positionOf: (id) => positions.get(id) ?? null,
      displayOf: (id) => ({ displayName: `Name ${id}`, handle: id }),
      otherAvatars: () => [...others.values()],
      zoneRecording: (zoneId) => recording.has(zoneId),
    },
    settings: { get: () => settings, subscribe: () => () => {} },
    loadFactory: async () => factory,
    sendRenew: (room) => {
      sent.push(room);
      return true;
    },
    sendPublishing: (publishing) => {
      published.push(publishing);
      return true;
    },
    isPageVisible: () => visible,
    now: () => now,
  });
  session.start();
  const place = (userId: string, tiles: number) => positions.set(userId, { x: tiles * TILE_PX, y: 0 });
  const join = (client: FakeMediaClient, userId: string, tiles: number, extra = {}) => {
    place(userId, tiles);
    client.joinRemote({ userId, name: userId, cameraOn: true, micOn: true, ...extra });
  };
  return {
    session,
    clients,
    sent,
    published,
    place,
    join,
    setNow: (t: number) => {
      now = t;
    },
    setSelf: (p: Point | null) => {
      self = p;
    },
    setZone: (id: string | null) => {
      selfZoneId = id;
    },
    now: () => now,
    setClientOptions: (patch: Partial<FakeMediaClientOptions>) => Object.assign(clientOptions, patch),
    others,
    recording,
    setVisible: (v: boolean) => {
      visible = v;
    },
  };
}

describe("rooms", () => {
  test("connects to the space room after media:granted with zoneId null when someone is near", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    expect(t.clients.length).toBe(1);
    expect(t.clients[0]?.connected).toEqual({ url: FAKE_MEDIA_URL, token: `tok-${SPACE}` });
    expect(t.session.getSnapshot().rooms).toEqual({ space: "connected", zone: "idle" });
    expect(t.session.getSnapshot().activeRoom).toBe("space");
  });

  test("a zone grant leaves proximity and joins the zone room; revoke returns to the space room at once", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN));
    await flush();
    const [space, zone] = t.clients;
    expect(space?.connected).toBeNull();
    expect(zone?.connected?.token).toBe(`tok-${ZONE}`);
    expect(t.session.getSnapshot().activeRoom).toBe("zone");
    expect(t.session.getSnapshot().rooms).toEqual({ space: "idle", zone: "connected" });

    t.session.handleMessage(revoked(ZONE));
    await flush();
    expect(zone?.connected).toBeNull();
    expect(t.clients.length).toBe(3);
    expect(t.clients[2]?.connected?.token).toBe(`tok-${SPACE}`);
    expect(t.session.getSnapshot().activeRoom).toBe("space");
    expect(t.session.getSnapshot().rooms).toEqual({ space: "connected", zone: "idle" });
  });

  test("a failed connection records its detail once", async () => {
    const warning = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const t = setup({
        clientOptions: { connectError: "connection_failed", connectDetail: "signaling handshake failed" },
      });
      t.session.handleMessage(grant(SPACE, null, 3_600_000));
      await flush();
      expect(t.session.getSnapshot().rooms.space).toBe("failed");
      expect(t.session.getSnapshot().errors).toEqual([
        {
          kind: "room",
          code: "connection_failed",
          room: "space",
          detail: "signaling handshake failed",
        },
      ]);
      expect(warning).toHaveBeenCalledTimes(1);
      expect(warning).toHaveBeenCalledWith(
        "[media]",
        "room",
        "connection_failed",
        "signaling handshake failed",
      );
    } finally {
      warning.mockRestore();
    }
  });

  test("retry reconnects with the current grant and clears the room error", async () => {
    const warning = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const t = setup({ clientOptions: { connectError: "connection_failed" } });
      t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
      await flush();
      expect(t.session.getSnapshot().errors).toHaveLength(1);

      t.setClientOptions({ connectError: undefined });
      await t.session.retry();

      expect(t.clients).toHaveLength(2);
      expect(t.clients[1]?.connectCalls).toEqual([{ url: FAKE_MEDIA_URL, token: `tok-${SPACE}` }]);
      expect(t.session.getSnapshot().rooms.space).toBe("connected");
      expect(t.session.getSnapshot().errors).toEqual([]);
      expect(warning).toHaveBeenCalledTimes(1);
    } finally {
      warning.mockRestore();
    }
  });

  test("retry renews an expired grant before reconnecting", async () => {
    const t = setup({ clientOptions: { connectError: "connection_failed" } });
    const expiresAt = t.now() + 1_000;
    t.session.handleMessage(grant(SPACE, null, expiresAt));
    await flush();
    t.setNow(expiresAt);

    await t.session.retry();

    expect(t.sent).toEqual([SPACE]);
    expect(t.clients).toHaveLength(1);
    t.setClientOptions({ connectError: undefined });
    t.session.handleMessage(grant(SPACE, null, expiresAt + 60 * MIN, true, "renewed-token"));
    await flush();
    expect(t.clients).toHaveLength(2);
    expect(t.clients[1]?.connected?.token).toBe("renewed-token");
  });

  test("a dropped disconnect retries once after two seconds and shows the second failure", async () => {
    const warning = spyOn(console, "warn").mockImplementation(() => {});
    const t = setup();
    try {
      t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
      await flush();
      t.setClientOptions({ connectError: "connection_failed", connectDetail: "retry connection failed" });
      t.clients[0]?.simulateDisconnect("dropped", "SERVER_SHUTDOWN");
      expect(t.session.getSnapshot().errors).toEqual([]);
      expect(t.clients).toHaveLength(1);
      expect(warning).toHaveBeenCalledTimes(1);

      await new Promise((resolve) => setTimeout(resolve, 2_500));

      expect(t.clients).toHaveLength(2);
      expect(t.clients[1]?.connectCalls).toEqual([{ url: FAKE_MEDIA_URL, token: `tok-${SPACE}` }]);
      expect(t.session.getSnapshot().errors).toEqual([
        {
          kind: "room",
          code: "connection_failed",
          room: "space",
          detail: "retry connection failed",
        },
      ]);
      expect(warning).toHaveBeenCalledTimes(2);
    } finally {
      t.session.stop();
      warning.mockRestore();
    }
  });
});

describe("proximity (F-MED-01)", () => {
  test("audio turns on below 3 tiles, stays on up to 3.6, off beyond", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    t.join(client, "a", 3.3);
    t.join(client, "b", 2.9);
    t.session.tick();
    expect(client.subscriptions.get("a")).toEqual({ audio: false, video: false, screenShare: false });
    expect(client.subscriptions.get("b")).toEqual({ audio: true, video: true, screenShare: false });

    t.place("b", 3.3);
    t.place("a", 2.9);
    t.session.tick();
    expect(client.subscriptions.get("b")?.audio).toBe(true);
    expect(client.subscriptions.get("a")?.audio).toBe(true);

    t.place("b", 3.7);
    t.session.tick();
    expect(client.subscriptions.get("b")).toEqual({ audio: false, video: false, screenShare: false });
    expect(t.session.getSnapshot().participants.map((p) => p.userId)).toEqual(["a"]);
  });

  test("volume never drops below 15% while in range and falls with distance", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    t.join(client, "near", 0.5);
    t.join(client, "edge", 2.99);
    t.session.tick();
    const near = client.volumes.get("near") ?? 0;
    const edge = client.volumes.get("edge") ?? 0;
    expect(near).toBeGreaterThan(edge);
    expect(edge).toBeGreaterThanOrEqual(0.15);
    t.place("edge", 3.6);
    t.session.tick();
    expect(client.volumes.get("edge")).toBeGreaterThanOrEqual(0.15);
  });

  test("receives video from the 12 nearest only", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    for (let i = 0; i < 15; i++) t.join(client, `u${String(i).padStart(2, "0")}`, 0.5 + i * 0.1);
    t.session.tick();
    const withVideo = [...client.subscriptions.entries()].filter(([, s]) => s.video).map(([id]) => id);
    expect(withVideo.length).toBe(12);
    expect(withVideo).not.toContain("u12");
    expect(withVideo).not.toContain("u14");
    expect([...client.subscriptions.values()].filter((s) => s.audio).length).toBe(15);
  });

  test("audio only receive setting subscribes to no video", async () => {
    const t = setup({ settings: { videoReceive: "audio_only" } });
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    t.join(client, "a", 1);
    t.session.tick();
    expect(client.subscriptions.get("a")).toEqual({ audio: true, video: false, screenShare: false });
  });

  describe("visible video users", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `u${String(i).padStart(2, "0")}`);

    async function crowd(settings: Partial<DeviceSettings> = {}) {
      const t = setup({ settings });
      t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
      await flush();
      const client = t.clients[0] as FakeMediaClient;
      for (const [i, id] of ids.entries()) t.join(client, id, 0.5 + i * 0.1);
      t.session.tick();
      const withVideo = () =>
        [...client.subscriptions.entries()]
          .filter(([, s]) => s.video)
          .map(([id]) => id)
          .sort();
      const withAudio = () => [...client.subscriptions.values()].filter((s) => s.audio).length;
      return { t, client, withVideo, withAudio };
    }

    test("with 12 people and 9 visible, only those 9 have video and all 12 keep audio", async () => {
      const { t, withVideo, withAudio } = await crowd();
      expect(withVideo().length).toBe(12);
      t.session.setVisibleVideoUsers(ids.slice(3));
      expect(withVideo()).toEqual(ids.slice(3));
      expect(withAudio()).toBe(12);
    });

    test("changing the set resubscribes only the difference", async () => {
      const { t, client, withVideo } = await crowd();
      t.session.setVisibleVideoUsers(ids.slice(0, 9));
      const calls: string[] = [];
      const original = client.setSubscription.bind(client);
      client.setSubscription = (userId, sub) => {
        calls.push(userId);
        original(userId, sub);
      };
      t.session.setVisibleVideoUsers(ids.slice(1, 10));
      expect(calls.sort()).toEqual(["u00", "u09"]);
      expect(withVideo()).toEqual(ids.slice(1, 10));
      calls.length = 0;
      t.session.setVisibleVideoUsers([...ids.slice(1, 10)].reverse());
      expect(calls).toEqual([]);
    });

    test("null restores the normal rule", async () => {
      const { t, withVideo } = await crowd();
      t.session.setVisibleVideoUsers(ids.slice(0, 9));
      t.session.setVisibleVideoUsers(null);
      expect(withVideo()).toEqual(ids);
    });

    test("audio only keeps all video off even when visible", async () => {
      const { t, withVideo, withAudio } = await crowd({ videoReceive: "audio_only" });
      t.session.setVisibleVideoUsers(ids);
      expect(withVideo()).toEqual([]);
      expect(withAudio()).toBe(12);
    });

    test("an unknown id in the set is ignored", async () => {
      const { t, client, withVideo } = await crowd();
      t.session.setVisibleVideoUsers(["u00", "ghost"]);
      expect(withVideo()).toEqual(["u00"]);
      expect(client.subscriptions.has("ghost")).toBe(false);
    });

    test("a person who joins later gets no video until visible", async () => {
      const { t, client, withVideo } = await crowd();
      t.session.setVisibleVideoUsers(["u00"]);
      t.join(client, "late", 0.4);
      t.session.tick();
      expect(withVideo()).toEqual(["u00"]);
      t.session.setVisibleVideoUsers(["u00", "late"]);
      expect(withVideo()).toEqual(["late", "u00"]);
    });
  });

  test("in a zone everyone in the room is received, whatever the distance", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN));
    await flush();
    const zone = t.clients[1] as FakeMediaClient;
    t.join(zone, "far", 20);
    t.session.tick();
    expect(zone.subscriptions.get("far")).toEqual({ audio: true, video: true, screenShare: false });
    expect(t.session.getSnapshot().participants.map((p) => p.userId)).toEqual(["far"]);
  });
});

describe("microphone and camera", () => {
  test("M and C keys map to the toggles and are ignored while typing", () => {
    expect(mediaKeyAction({ code: "KeyM" })).toBe("mic");
    expect(mediaKeyAction({ code: "KeyC" })).toBe("camera");
    expect(mediaKeyAction({ code: "KeyV" })).toBeNull();
    expect(mediaKeyAction({ code: "KeyM", target: { tagName: "INPUT" } })).toBeNull();
    expect(mediaKeyAction({ code: "KeyM", target: { tagName: "TEXTAREA" } })).toBeNull();
    expect(mediaKeyAction({ code: "KeyC", target: { tagName: "DIV", isContentEditable: true } })).toBeNull();
    expect(mediaKeyAction({ code: "KeyM", ctrlKey: true })).toBeNull();
    expect(mediaKeyAction({ code: "KeyM", repeat: true })).toBeNull();
  });

  test("reports the local speaking state only while the mic is on", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    client.setLocalSpeaking(true);
    expect(t.session.getSnapshot().localSpeaking).toBe(false);
    await t.session.toggleMic();
    client.setLocalSpeaking(true);
    expect(t.session.getSnapshot().localSpeaking).toBe(true);
    client.setLocalSpeaking(false);
    expect(t.session.getSnapshot().localSpeaking).toBe(false);
  });

  test("toggling turns the local mic and camera on and off", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    expect(t.session.getSnapshot().localMic).toBe(false);
    await t.session.toggleMic();
    await t.session.toggleCamera();
    expect(client.micOn).toBe(true);
    expect(client.cameraOn).toBe(true);
    expect(t.session.getSnapshot()).toMatchObject({ localMic: true, localCamera: true, canPublish: true });
    await t.session.toggleMic();
    expect(client.micOn).toBe(false);
    expect(t.session.getSnapshot().localMic).toBe(false);
  });

  test("canPublish false disables the controls and never publishes", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN, false));
    await flush();
    const client = t.clients[0] as FakeMediaClient;
    await t.session.toggleMic();
    await t.session.toggleCamera();
    expect(client.micOn).toBe(false);
    expect(client.cameraOn).toBe(false);
    expect(t.session.getSnapshot().canPublish).toBe(false);
  });

  test("a quiet zone turns the mic off by itself and leaving restores it", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    await t.session.toggleMic();
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN, false));
    await flush();
    const zone = t.clients[1] as FakeMediaClient;
    expect(zone.micOn).toBe(false);
    expect(t.session.getSnapshot()).toMatchObject({ canPublish: false, localMic: false });
    t.session.handleMessage(revoked(ZONE));
    await flush();
    expect((t.clients[2] as FakeMediaClient).micOn).toBe(true);
    expect(t.session.getSnapshot().localMic).toBe(true);
  });

  test("permission denied is a typed error and leaves the mic off", async () => {
    const { factory } = createFakeMediaClientFactory({ deviceErrors: { microphone: "permission_denied" } });
    const session = new MediaSession({
      world: {
        selfZoneId: () => null,
        selfPosition: () => ({ x: 0, y: 0 }),
        positionOf: () => null,
        displayOf: () => null,
        otherAvatars: () => [{ zoneId: null, publishing: true, x: TILE_PX, y: 0 }],
        zoneRecording: () => false,
      },
      settings: { get: () => DEFAULT_DEVICE_SETTINGS, subscribe: () => () => {} },
      loadFactory: async () => factory,
      sendRenew: () => true,
      sendPublishing: () => true,
      now: () => 0,
    });
    session.handleMessage(grant(SPACE, null, 3_600_000));
    await flush();
    await session.toggleMic();
    expect(session.getSnapshot().localMic).toBe(false);
    expect(session.getSnapshot().errors).toContainEqual({
      kind: "microphone",
      code: "permission_denied",
      room: "space",
    });
    session.clearError("microphone");
    expect(session.getSnapshot().errors).toEqual([]);
  });
});

describe("token renewal", () => {
  test("sends media:renew when 5 minutes remain, at most once per 10 seconds", async () => {
    const t = setup();
    const expiresAt = t.now() + 60 * MIN;
    t.session.handleMessage(grant(SPACE, null, expiresAt));
    await flush();
    t.setNow(expiresAt - 5 * MIN - 1);
    t.session.recordActivity();
    t.session.tick();
    expect(t.sent).toEqual([]);
    t.setNow(expiresAt - 5 * MIN);
    t.session.recordActivity();
    t.session.tick();
    expect(t.sent).toEqual([SPACE]);
    t.setNow(expiresAt - 5 * MIN + 9_999);
    t.session.recordActivity();
    t.session.tick();
    expect(t.sent.length).toBe(1);
    t.setNow(expiresAt - 5 * MIN + 10_000);
    t.session.recordActivity();
    t.session.tick();
    expect(t.sent.length).toBe(2);
  });

  test("a renewed grant with the same canPublish does not reconnect; the token is kept for later", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN, true, "old"));
    await flush();
    t.session.handleMessage(grant(SPACE, null, t.now() + 20 * MIN, true, "new"));
    await flush();
    expect(t.clients.length).toBe(1);
    expect(t.clients[0]?.disconnectCount).toBe(0);
    expect(t.clients[0]?.connected?.token).toBe("old");

    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN));
    await flush();
    t.session.handleMessage(revoked(ZONE));
    await flush();
    expect(t.clients[2]?.connected?.token).toBe("new");
  });

  test("a renewed grant reconnects when canPublish changed", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN, true, "old"));
    await flush();
    t.session.handleMessage(grant(SPACE, null, t.now() + 20 * MIN, false, "new"));
    await flush();
    expect(t.clients.length).toBe(2);
    expect(t.clients[0]?.connected).toBeNull();
    expect(t.clients[1]?.connected?.token).toBe("new");
    expect(t.session.getSnapshot()).toMatchObject({ canPublish: false });
  });

  test("a drop with an expired token sends media:renew first and reconnects with the new grant", async () => {
    const t = setup();
    const expiresAt = t.now() + 10 * MIN;
    t.session.handleMessage(grant(SPACE, null, expiresAt, true, "old"));
    await flush();
    t.setNow(expiresAt);
    t.session.recordActivity();
    t.clients[0]?.simulateDisconnect();
    expect(t.sent).toEqual([]);
    expect(t.clients.length).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(t.sent).toEqual([SPACE]);
    t.setNow(expiresAt + 10_000);
    t.session.recordActivity();
    t.session.tick();
    expect(t.sent).toEqual([SPACE, SPACE]);
    t.session.handleMessage(grant(SPACE, null, expiresAt + 10 * MIN, true, "new"));
    await flush();
    expect(t.clients[1]?.connected?.token).toBe("new");
  });

  test("removed by the server from a zone room returns to the space room, not the zone", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN));
    await flush();
    t.clients[1]?.simulateDisconnect("removed");
    await flush();
    expect(t.clients.length).toBe(3);
    expect(t.clients[2]?.connected?.token).toBe(`tok-${SPACE}`);
    expect(t.session.getSnapshot().rooms).toEqual({ space: "connected", zone: "idle" });
    t.session.handleMessage(snapshotMsg);
    expect(t.sent).toEqual([]);
  });

  test("after the socket resumes inside a zone the client renews the zone room", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN));
    await flush();
    t.setZone("z1");
    t.session.handleMessage(snapshotMsg);
    expect(t.sent).toEqual([ZONE]);
  });

  test("after the socket resumes outside the zone the client goes back to the space room", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN));
    await flush();
    t.setZone(null);
    t.session.handleMessage(snapshotMsg);
    await flush();
    expect(t.sent).toEqual([]);
    expect(t.session.getSnapshot().activeRoom).toBe("space");
  });
});

describe("call quality settings (F-MED-06)", () => {
  function qualitySetup(initial: Partial<DeviceSettings>) {
    const { factory, clients } = createFakeMediaClientFactory();
    let settings: DeviceSettings = { ...DEFAULT_DEVICE_SETTINGS, ...initial };
    const listeners = new Set<() => void>();
    const session = new MediaSession({
      world: {
        selfZoneId: () => null,
        selfPosition: () => ({ x: 0, y: 0 }),
        positionOf: () => ({ x: 0, y: 0 }),
        displayOf: () => null,
        otherAvatars: () => [{ zoneId: null, publishing: true, x: TILE_PX, y: 0 }],
        zoneRecording: () => false,
      },
      settings: {
        get: () => settings,
        subscribe: (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
      },
      loadFactory: async () => factory,
      sendRenew: () => true,
      sendPublishing: () => true,
      now: () => 1_000_000,
    });
    session.start();
    return {
      session,
      clients,
      change(patch: Partial<DeviceSettings>) {
        settings = { ...settings, ...patch };
        for (const l of listeners) l();
      },
    };
  }

  test("the stored send quality is passed at connect and re-applied on change", async () => {
    const t = qualitySetup({ videoSend: "saver" });
    t.session.handleMessage(grant(SPACE, null, 1_000_000 + 60 * MIN));
    await flush();
    expect(t.clients[0]?.sendQualities).toEqual(["saver"]);
    t.change({ videoSend: "high" });
    await flush();
    expect(t.clients[0]?.sendQualities).toEqual(["saver", "high"]);
  });

  test("data saver asks for the low video layer, audio only receives no video", async () => {
    const t = qualitySetup({ videoReceive: "data_saver" });
    t.session.handleMessage(grant(SPACE, null, 1_000_000 + 60 * MIN));
    await flush();
    t.clients[0]?.joinRemote({ userId: "u2", name: "U2", cameraOn: true });
    t.session.tick();
    expect(t.clients[0]?.receiveVideoQuality).toBe("low");
    t.change({ videoReceive: "audio_only" });
    await flush();
    t.session.tick();
    expect(t.clients[0]?.subscriptions.get("u2")?.video).toBe(false);
    t.change({ videoReceive: "auto" });
    await flush();
    expect(t.clients[0]?.receiveVideoQuality).toBe("auto");
  });

  test("poor and lost network is exposed in the snapshot, unknown until measured", async () => {
    const t = qualitySetup({});
    expect(t.session.getSnapshot().network).toBe("unknown");
    t.session.handleMessage(grant(SPACE, null, 1_000_000 + 60 * MIN));
    await flush();
    expect(t.session.getSnapshot().network).toBe("unknown");
    t.clients[0]?.setNetwork("poor");
    expect(t.session.getSnapshot().network).toBe("poor");
    t.clients[0]?.setNetwork("good");
    expect(t.session.getSnapshot().network).toBe("good");
  });
});

describe("screen sharing in a zone (F-MED-05)", () => {
  test("allowed only in a zone with canPublish, stops on leave or browser stop, and viewers subscribe unless audio_only", async () => {
    const t = setup();
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    expect(t.session.getSnapshot().canShareScreen).toBe(false);
    await t.session.startScreenShare("text");
    expect(t.session.getSnapshot().localScreenShare).toBe(false);

    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN, true));
    await flush();
    const zone = t.clients[1] as FakeMediaClient;
    expect(t.session.getSnapshot().canShareScreen).toBe(true);

    await t.session.startScreenShare("text");
    expect(t.session.getSnapshot().localScreenShare).toBe(true);
    expect(zone.screenShareCalls).toEqual([{ enabled: true, mode: "text" }]);

    zone.stopLocalScreenShare();
    expect(t.session.getSnapshot().localScreenShare).toBe(false);

    await t.session.startScreenShare("video");
    expect(t.session.getSnapshot().localScreenShare).toBe(true);
    zone.joinRemote({ userId: "u2", name: "An", screenShareOn: true });
    expect(zone.subscriptions.get("u2")?.screenShare).toBe(true);
    expect(t.session.getSnapshot().participants[0]?.screenShareActive).toBe(true);

    t.session.handleMessage(revoked(ZONE));
    await flush();
    expect(t.session.getSnapshot().localScreenShare).toBe(false);
    expect(t.session.getSnapshot().canShareScreen).toBe(false);
  });

  test("cancelling the screen picker leaves no error, a blocked capture shows one", async () => {
    for (const [screen, codes] of [
      ["cancelled", []],
      ["permission_denied", ["permission_denied"]],
    ] as const) {
      const t = setup({ clientOptions: { deviceErrors: { screen } } });
      t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN, true));
      await flush();
      await t.session.startScreenShare("text");
      const snapshot = t.session.getSnapshot();
      expect(snapshot.localScreenShare).toBe(false);
      expect(snapshot.errors.filter((e) => e.kind === "screen").map((e) => e.code)).toEqual([...codes]);
    }
  });
});

describe("connect only when someone is there", () => {
  test("alone in the lobby the space room waits; it connects when someone comes within 3 tiles", async () => {
    const t = setup();
    t.others.clear();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    expect(t.clients.length).toBe(0);
    expect(t.session.getSnapshot()).toMatchObject({
      activeRoom: "space",
      standby: true,
      rooms: { space: "idle", zone: "idle" },
      canPublish: true,
    });
    t.others.set("u2", { x: 3 * TILE_PX, y: 0, zoneId: null, publishing: true });
    t.session.tick();
    await flush();
    expect(t.clients.length).toBe(0);
    t.others.set("u2", { x: 2.9 * TILE_PX, y: 0, zoneId: null, publishing: true });
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected?.token).toBe(`tok-${SPACE}`);
    expect(t.session.getSnapshot()).toMatchObject({ standby: false, rooms: { space: "connected" } });
  });

  test("someone inside a zone does not wake the lobby room", async () => {
    const t = setup();
    t.others.clear();
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: "z9", publishing: true });
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    expect(t.clients.length).toBe(0);
  });

  test("the space room stays 30 seconds after the last person moves away beyond 3.6 tiles", async () => {
    const t = setup();
    t.others.clear();
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: null, publishing: true });
    const start = t.now();
    t.session.handleMessage(grant(SPACE, null, start + 10 * MIN));
    await flush();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.others.set("u2", { x: 3.5 * TILE_PX, y: 0, zoneId: null, publishing: true });
    t.setNow(start + 60_000);
    t.session.tick();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.others.set("u2", { x: 3.7 * TILE_PX, y: 0, zoneId: null, publishing: true });
    t.setNow(start + 61_000);
    t.session.tick();
    t.setNow(start + 60_000 + 29_999);
    t.session.tick();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.setNow(start + 60_000 + 30_000);
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected).toBeNull();
    expect(t.session.getSnapshot()).toMatchObject({ standby: true, rooms: { space: "idle" } });
  });

  test("the mic wish survives standby and is applied when someone comes", async () => {
    const t = setup();
    t.others.clear();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    await t.session.toggleMic();
    expect(t.session.getSnapshot()).toMatchObject({ standby: true, localMic: true, canPublish: true });
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: null, publishing: true });
    t.session.tick();
    await flush();
    expect(t.clients[0]?.micOn).toBe(true);
    expect(t.session.getSnapshot()).toMatchObject({ standby: false, localMic: true });
  });

  test("waking with an expired grant renews it before connecting", async () => {
    const t = setup();
    t.others.clear();
    const expiresAt = t.now() + 10 * MIN;
    t.session.handleMessage(grant(SPACE, null, expiresAt));
    await flush();
    t.setNow(expiresAt + 1);
    t.session.recordActivity();
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: null, publishing: true });
    t.session.tick();
    await flush();
    expect(t.sent).toEqual([SPACE]);
    expect(t.clients.length).toBe(0);
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN, true, "fresh"));
    await flush();
    expect(t.clients[0]?.connected?.token).toBe("fresh");
  });

  test("alone in a zone the zone room waits; a second person connects it", async () => {
    const t = setup();
    t.others.clear();
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: null, publishing: true });
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.setZone("z1");
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN));
    await flush();
    expect(t.clients[0]?.connected).toBeNull();
    expect(t.clients.length).toBe(1);
    expect(t.session.getSnapshot()).toMatchObject({
      activeRoom: "zone",
      standby: true,
      canShareScreen: false,
    });
    t.others.set("u3", { x: 50 * TILE_PX, y: 0, zoneId: "z1", publishing: true });
    t.session.tick();
    await flush();
    expect(t.clients[1]?.connected?.token).toBe(`tok-${ZONE}`);
    expect(t.session.getSnapshot()).toMatchObject({ activeRoom: "zone", standby: false });
  });

  test("a recording keeps the zone room connected for one person with the mic on", async () => {
    const t = setup();
    t.others.clear();
    t.setZone("z1");
    t.recording.add("z1");
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN));
    await flush();
    expect(t.session.getSnapshot()).toMatchObject({ activeRoom: "zone", standby: true });
    await t.session.toggleMic();
    await flush();
    expect(t.session.getSnapshot()).toMatchObject({ activeRoom: "zone", rooms: { zone: "connected" } });
    t.recording.delete("z1");
    t.setNow(t.now() + 30_000);
    t.session.tick();
    await flush();
    expect(t.session.getSnapshot()).toMatchObject({ activeRoom: "zone", standby: true });
  });

  test("leaving the zone while nobody is near returns to a waiting space room", async () => {
    const t = setup();
    t.others.clear();
    t.others.set("u3", { x: 0, y: 0, zoneId: "z1", publishing: true });
    t.setZone("z1");
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN));
    await flush();
    expect(t.session.getSnapshot().rooms.zone).toBe("connected");
    t.setZone(null);
    t.session.handleMessage(revoked(ZONE));
    await flush();
    expect(t.session.getSnapshot()).toMatchObject({
      activeRoom: "space",
      standby: true,
      rooms: { space: "idle", zone: "idle" },
    });
  });
});

describe("idle and hidden tab", () => {
  test("10 minutes without activity on a visible page leaves the room; activity reconnects", async () => {
    const t = setup();
    const start = t.now();
    t.session.handleMessage(grant(SPACE, null, start + 60 * MIN));
    await flush();
    t.setNow(start + 10 * MIN - 1);
    t.session.tick();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.setNow(start + 10 * MIN);
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected).toBeNull();
    expect(t.session.getSnapshot().standby).toBe(true);
    t.session.recordActivity();
    await flush();
    expect(t.clients[1]?.connected).not.toBeNull();
  });

  test("a hidden page leaves after 2 minutes without activity", async () => {
    const t = setup();
    const start = t.now();
    t.session.handleMessage(grant(SPACE, null, start + 60 * MIN));
    await flush();
    t.setVisible(false);
    t.setNow(start + 2 * MIN - 1);
    t.session.tick();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.setNow(start + 2 * MIN);
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected).toBeNull();
    t.setVisible(true);
    t.session.recordActivity();
    await flush();
    expect(t.clients[1]?.connected).not.toBeNull();
  });

  test("someone speaking in range counts as activity", async () => {
    const t = setup();
    const start = t.now();
    t.session.handleMessage(grant(SPACE, null, start + 60 * MIN));
    await flush();
    t.join(t.clients[0] as FakeMediaClient, "u2", 1, { speaking: true });
    t.setVisible(false);
    t.setNow(start + 5 * MIN);
    t.session.tick();
    t.setNow(start + 6 * MIN);
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected).not.toBeNull();
  });

  test("sharing the screen is never treated as idle", async () => {
    const t = setup();
    const start = t.now();
    t.setZone("z1");
    t.session.handleMessage(grant(SPACE, null, start + 60 * MIN));
    t.session.handleMessage(grant(ZONE, "z1", start + 60 * MIN));
    await flush();
    await t.session.startScreenShare("text");
    expect(t.session.getSnapshot().localScreenShare).toBe(true);
    t.setVisible(false);
    t.setNow(start + 30 * MIN);
    t.session.tick();
    await flush();
    expect(t.session.getSnapshot()).toMatchObject({ standby: false, localScreenShare: true });
  });
});

describe("connect only when someone has a microphone, camera or screen share on", () => {
  const silentMate = (t: ReturnType<typeof setup>, zoneId: string | null) => {
    t.others.clear();
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId, publishing: false });
  };

  test("near someone with nothing on the space room waits; it connects when they turn something on", async () => {
    const t = setup();
    silentMate(t, null);
    const start = t.now();
    t.session.handleMessage(grant(SPACE, null, start + 10 * MIN));
    await flush();
    expect(t.clients.length).toBe(0);
    expect(t.session.getSnapshot()).toMatchObject({ standby: true, canPublish: true });
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: null, publishing: true });
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected?.token).toBe(`tok-${SPACE}`);
    t.setNow(start + 1_000);
    t.session.tick();
    t.others.set("u2", { x: TILE_PX, y: 0, zoneId: null, publishing: false });
    t.setNow(start + 1_000 + 29_999);
    t.session.tick();
    expect(t.clients[0]?.connected).not.toBeNull();
    t.setNow(start + 1_000 + 30_000);
    t.session.tick();
    await flush();
    expect(t.clients[0]?.connected).toBeNull();
    expect(t.session.getSnapshot()).toMatchObject({ standby: true });
  });

  test("turning the own mic on connects at once and tells world; turning it off tells world too", async () => {
    const t = setup();
    silentMate(t, null);
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    expect(t.published).toEqual([]);
    await t.session.toggleMic();
    await flush();
    expect(t.published).toEqual([true]);
    expect(t.clients[0]?.micOn).toBe(true);
    expect(t.session.getSnapshot()).toMatchObject({ standby: false, localMic: true });
    t.setNow(t.now() + 1_000);
    await t.session.toggleMic();
    expect(t.published).toEqual([true, false]);
  });

  test("a mic wish alone in the lobby is still told to world, so whoever comes near connects", async () => {
    const t = setup();
    t.others.clear();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    await t.session.toggleMic();
    await flush();
    expect(t.clients.length).toBe(0);
    expect(t.published).toEqual([true]);
  });

  test("a mic wish that cannot publish (quiet zone) is not told to world and does not connect", async () => {
    const t = setup();
    silentMate(t, "z1");
    t.setZone("z1");
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN, false));
    await flush();
    await t.session.toggleMic();
    await flush();
    expect(t.published).toEqual([]);
    expect(t.clients.length).toBe(0);
  });

  test("idle stops telling world, even with the mic on", async () => {
    const t = setup();
    t.others.clear();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    await t.session.toggleMic();
    t.setNow(t.now() + 10 * MIN);
    t.session.tick();
    expect(t.published).toEqual([true, false]);
    t.setNow(t.now() + 1_000);
    t.session.recordActivity();
    t.session.tick();
    expect(t.published).toEqual([true, false, true]);
  });

  test("after the socket comes back the state is sent again", async () => {
    const t = setup();
    t.others.clear();
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    await flush();
    await t.session.toggleMic();
    t.setNow(t.now() + 1_000);
    t.session.handleMessage(snapshotMsg);
    t.session.tick();
    expect(t.published).toEqual([true, true]);
  });

  test("in a zone with a silent mate, sharing the screen connects first, then shares", async () => {
    const t = setup();
    silentMate(t, "z1");
    t.setZone("z1");
    t.session.handleMessage(grant(SPACE, null, t.now() + 10 * MIN));
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 10 * MIN));
    await flush();
    expect(t.clients.length).toBe(0);
    expect(t.session.getSnapshot()).toMatchObject({
      activeRoom: "zone",
      standby: true,
      canShareScreen: true,
    });
    await t.session.startScreenShare("video");
    expect(t.published).toEqual([true]);
    await flush();
    const zone = t.clients[0];
    expect(zone?.connected?.token).toBe(`tok-${ZONE}`);
    expect(zone?.screenShareCalls).toEqual([{ enabled: true, mode: "video" }]);
    expect(t.session.getSnapshot()).toMatchObject({ standby: false, localScreenShare: true });
  });
});

describe("microphone at a shared rhythm break (02 §4.2)", () => {
  async function inZone(canPublish = true, clientOptions: FakeMediaClientOptions = {}) {
    const t = setup({ clientOptions });
    t.setZone("z1");
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN, canPublish));
    await flush();
    const client = t.clients.at(-1) as FakeMediaClient;
    return { t, client, pause: { zoneId: "z1", endsAt: t.now() + 10 * MIN } };
  }

  test("opens at the break and closes when work resumes", async () => {
    const { t, client, pause } = await inZone();
    await t.session.setRhythmBreak(pause);
    expect(client.micOn).toBe(true);
    expect(t.session.getSnapshot().localMic).toBe(true);
    await t.session.setRhythmBreak(null);
    expect(client.micOn).toBe(false);
    expect(t.session.getSnapshot().localMic).toBe(false);
  });

  test("leaves a microphone the person opened before the break alone", async () => {
    const { t, client, pause } = await inZone();
    await t.session.toggleMic();
    await t.session.setRhythmBreak(pause);
    await t.session.setRhythmBreak(null);
    expect(client.micOn).toBe(true);
  });

  test("a microphone reopened by hand during the break stays open", async () => {
    const { t, client, pause } = await inZone();
    await t.session.setRhythmBreak(pause);
    await t.session.toggleMic();
    expect(client.micOn).toBe(false);
    await t.session.toggleMic();
    await t.session.setRhythmBreak(null);
    expect(client.micOn).toBe(true);
  });

  test("turning it off by hand holds for that break only", async () => {
    const { t, client, pause } = await inZone();
    await t.session.setRhythmBreak(pause);
    await t.session.toggleMic();
    await t.session.setRhythmBreak({ ...pause });
    await t.session.setRhythmBreak(null);
    await t.session.setRhythmBreak(pause);
    expect(client.micOn).toBe(false);
    await t.session.setRhythmBreak(null);
    await t.session.setRhythmBreak({ ...pause, endsAt: pause.endsAt + 60 * MIN });
    expect(client.micOn).toBe(true);
  });

  test("never opens where publishing is not allowed, nor later in a room that allows it", async () => {
    const { t, client, pause } = await inZone(false);
    await t.session.setRhythmBreak(pause);
    expect(client.micOn).toBe(false);
    t.setZone(null);
    t.session.handleMessage(revoked(ZONE));
    await flush();
    expect(t.session.getSnapshot()).toMatchObject({ activeRoom: "space", localMic: false });
    expect(t.clients.at(-1)?.micOn).toBe(false);
  });

  test("leaving the zone during the break does not carry the open microphone to the lobby", async () => {
    const { t, pause } = await inZone();
    await t.session.setRhythmBreak(pause);
    t.setZone(null);
    t.session.handleMessage(revoked(ZONE));
    expect(t.session.getSnapshot().localMic).toBe(false);
    await flush();
    expect(t.session.getSnapshot().activeRoom).toBe("space");
    expect(t.clients.at(-1)?.micOn).toBe(false);
  });

  test("waits for the grant of the zone when the break is known first", async () => {
    const t = setup();
    t.setZone("z1");
    t.session.handleMessage(grant(SPACE, null, t.now() + 60 * MIN));
    await flush();
    await t.session.setRhythmBreak({ zoneId: "z1", endsAt: t.now() + 5 * MIN });
    expect(t.clients[0]?.micOn).toBe(false);
    t.session.handleMessage(grant(ZONE, "z1", t.now() + 60 * MIN));
    await flush();
    expect(t.clients.at(-1)?.micOn).toBe(true);
  });

  test("a permission prompt answered after the break leaves the microphone off", async () => {
    const { t, client, pause } = await inZone();
    const turnMic = client.setMicEnabled.bind(client);
    let answer = () => {};
    client.setMicEnabled = async (enabled) => {
      if (enabled) await new Promise<void>((resolve) => (answer = resolve));
      return turnMic(enabled);
    };
    const opening = t.session.setRhythmBreak(pause);
    await t.session.setRhythmBreak(null);
    answer();
    await opening;
    expect(client.micOn).toBe(false);
    expect(t.session.getSnapshot().localMic).toBe(false);
  });
});
