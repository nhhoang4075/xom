import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ConnectionQuality, DisconnectReason, RoomEvent, Track, VideoQuality } from "livekit-client";
import {
  cameraCaptureOf,
  cameraPlanOf,
  deviceOfErrorKind,
  isScreenPickerCancel,
  LiveKitMediaClient,
  screenSharePlanOf,
} from "#src/media/livekit-client.ts";

const played = new Set<object>();
const original = globalThis.document;

beforeAll(() => {
  globalThis.document = {
    body: { appendChild: (element: object) => played.add(element) },
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as Document;
});

afterAll(() => {
  globalThis.document = original;
});

function remoteTrack(kind: Track.Kind) {
  const element = { remove: () => played.delete(element) };
  return { kind, attach: () => element, detach: () => [element] };
}

function roomOf(client: LiveKitMediaClient) {
  return (client as unknown as { room: { emit: (event: RoomEvent, ...args: unknown[]) => void } }).room;
}

describe("LiveKitMediaClient remote audio", () => {
  const client = new LiveKitMediaClient({
    onParticipantsChanged: () => {},
    onDisconnected: () => {},
    onNetworkChanged: () => {},
    onDeviceError: () => {},
  });

  test("a subscribed microphone is played until it is unsubscribed", () => {
    const track = remoteTrack(Track.Kind.Audio);
    roomOf(client).emit(RoomEvent.TrackSubscribed, track);
    expect(played.size).toBe(1);
    roomOf(client).emit(RoomEvent.TrackUnsubscribed, track);
    expect(played.size).toBe(0);
  });

  test("a subscribed camera adds no audio element", () => {
    roomOf(client).emit(RoomEvent.TrackSubscribed, remoteTrack(Track.Kind.Video), {});
    expect(played.size).toBe(0);
  });
});

describe("LiveKitMediaClient failure details", () => {
  test("preserves connection messages and disconnect reason names", async () => {
    const disconnected: Array<[string, string | undefined]> = [];
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: (cause, detail) => disconnected.push([cause, detail]),
      onNetworkChanged: () => {},
      onDeviceError: () => {},
    });
    const room = roomOf(client) as unknown as {
      connect: (...args: unknown[]) => Promise<void>;
      emit: (event: RoomEvent, ...args: unknown[]) => void;
    };
    room.connect = async () => {
      throw new Error("signaling handshake failed");
    };

    expect(await client.connect({ url: "wss://x", token: "t" })).toEqual({
      ok: false,
      error: "connection_failed",
      detail: "signaling handshake failed",
    });
    room.emit(RoomEvent.Disconnected, DisconnectReason.SERVER_SHUTDOWN);
    room.emit(RoomEvent.Disconnected, DisconnectReason.PARTICIPANT_REMOVED);
    expect(disconnected).toEqual([
      ["dropped", "SERVER_SHUTDOWN"],
      ["removed", "PARTICIPANT_REMOVED"],
    ]);
  });
});

describe("LiveKitMediaClient call quality", () => {
  test("send quality caps the 180/360/720 layers", () => {
    const saver = cameraPlanOf("saver");
    expect(saver.capture.resolution?.height).toBe(180);
    expect(saver.publish.simulcast).toBe(false);
    const standard = cameraPlanOf("standard");
    expect(standard.capture.resolution?.height).toBe(360);
    expect(standard.publish.videoSimulcastLayers?.map((l) => l.height)).toEqual([180]);
    for (const quality of ["auto", "high"] as const) {
      const plan = cameraPlanOf(quality);
      expect(plan.capture.resolution?.height).toBe(720);
      expect(plan.publish.videoSimulcastLayers?.map((l) => l.height)).toEqual([180, 360]);
    }
  });

  test("a live camera is published again with the new cap", async () => {
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: () => {},
      onDeviceError: () => {},
    });
    const calls: Array<[boolean, number | undefined]> = [];
    const local = roomOf(client) as unknown as {
      localParticipant: { isCameraEnabled: boolean; setCameraEnabled: unknown };
    };
    Object.defineProperty(local, "localParticipant", {
      value: {
        isCameraEnabled: true,
        setCameraEnabled: async (on: boolean, capture: { resolution?: { height: number } }) => {
          calls.push([on, capture.resolution?.height]);
        },
      },
    });
    await client.setCameraEnabled(true);
    calls.length = 0;
    expect((await client.setSendQuality("saver")).ok).toBe(true);
    expect(calls).toEqual([
      [false, 180],
      [true, 180],
    ]);
  });

  test("turning the camera off during a quality change leaves it off", async () => {
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: () => {},
      onDeviceError: () => {},
    });
    const state = { on: true };
    const local = {
      get isCameraEnabled() {
        return state.on;
      },
      setCameraEnabled: async (on: boolean) => {
        await new Promise((r) => setTimeout(r, 5));
        state.on = on;
      },
    };
    Object.defineProperty(roomOf(client), "localParticipant", { value: local });
    await client.setCameraEnabled(true);
    const change = client.setSendQuality("saver");
    const off = client.setCameraEnabled(false);
    await Promise.all([change, off]);
    expect(state.on).toBe(false);
  });

  test("data saver asks for the lowest layer of a subscribed camera", () => {
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: () => {},
      onDeviceError: () => {},
    });
    const requested: VideoQuality[] = [];
    const camera = {
      setSubscribed: () => {},
      setVideoQuality: (q: VideoQuality) => requested.push(q),
    };
    const participant = {
      identity: "u1",
      getTrackPublication: (s: Track.Source) => (s === Track.Source.Camera ? camera : undefined),
    };
    const room = roomOf(client) as unknown as { remoteParticipants: Map<string, unknown> };
    Object.defineProperty(room, "remoteParticipants", { value: new Map([["u1", participant]]) });
    client.setSubscription("u1", { audio: false, video: true });
    expect(requested).toEqual([]);
    client.setReceiveVideoQuality("low");
    expect(requested).toEqual([VideoQuality.LOW]);
  });

  test("poor and lost map to poor, local participant only", () => {
    const seen: string[] = [];
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: (q) => seen.push(q),
      onDeviceError: () => {},
    });
    const room = roomOf(client) as unknown as { localParticipant: object };
    const local = room.localParticipant;
    const emit = roomOf(client).emit.bind(roomOf(client));
    emit(RoomEvent.ConnectionQualityChanged, ConnectionQuality.Poor, local);
    emit(RoomEvent.ConnectionQualityChanged, ConnectionQuality.Lost, local);
    emit(RoomEvent.ConnectionQualityChanged, ConnectionQuality.Good, local);
    emit(RoomEvent.ConnectionQualityChanged, ConnectionQuality.Poor, {});
    expect(seen).toEqual(["poor", "poor", "good"]);
  });
});

describe("LiveKitMediaClient screen sharing (F-MED-05)", () => {
  test("device errors without a camera or microphone kind, like a cancelled screen picker, are ignored", () => {
    expect(deviceOfErrorKind("audioinput")).toBe("microphone");
    expect(deviceOfErrorKind("videoinput")).toBe("camera");
    expect(deviceOfErrorKind(undefined)).toBeNull();
    expect(deviceOfErrorKind("audiooutput")).toBeNull();
  });

  test("screenSharePlanOf uses 1080p15 detail for text and 1080p30 motion for video", () => {
    const text = screenSharePlanOf("text");
    expect(text.capture).toMatchObject({
      resolution: { width: 1920, height: 1080, frameRate: 15 },
      contentHint: "detail",
      selfBrowserSurface: "exclude",
    });
    expect(text.publish.screenShareEncoding?.maxFramerate).toBe(15);

    const video = screenSharePlanOf("video");
    expect(video.capture).toMatchObject({
      resolution: { width: 1920, height: 1080, frameRate: 30 },
      contentHint: "motion",
    });
    expect(video.publish.screenShareEncoding?.maxFramerate).toBe(30);
  });

  test("setScreenShareEnabled publishes with mode plan and LocalTrackUnpublished triggers onScreenShareEnded", async () => {
    let ended = 0;
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: () => {},
      onDeviceError: () => {},
      onScreenShareEnded: () => {
        ended += 1;
      },
    });
    const calls: unknown[][] = [];
    Object.defineProperty(roomOf(client), "localParticipant", {
      value: {
        setScreenShareEnabled: async (...args: unknown[]) => {
          calls.push(args);
        },
      },
    });

    const on = await client.setScreenShareEnabled(true, "text");
    expect(on).toEqual({ ok: true });
    expect(calls[0]?.[0]).toBe(true);
    expect(calls[0]?.[1]).toMatchObject({
      resolution: { width: 1920, height: 1080, frameRate: 15 },
      contentHint: "detail",
    });

    const off = await client.setScreenShareEnabled(false);
    expect(off).toEqual({ ok: true });
    expect(calls[1]).toEqual([false]);

    const emit = roomOf(client).emit.bind(roomOf(client));
    emit(RoomEvent.LocalTrackUnpublished, { source: Track.Source.Camera });
    expect(ended).toBe(0);
    emit(RoomEvent.LocalTrackUnpublished, { source: Track.Source.ScreenShare });
    expect(ended).toBe(1);
  });

  test("only explicit picker dismissal counts as cancel", async () => {
    expect(isScreenPickerCancel(new DOMException("Permission dismissed", "NotAllowedError"))).toBe(true);
    expect(isScreenPickerCancel(new DOMException("Permission denied", "NotAllowedError"))).toBe(false);
    expect(isScreenPickerCancel(new DOMException("The request is not allowed", "NotAllowedError"))).toBe(
      false,
    );
    expect(isScreenPickerCancel(new DOMException("aborted", "AbortError"))).toBe(false);
    expect(isScreenPickerCancel(new DOMException("Permission denied by system", "NotAllowedError"))).toBe(
      false,
    );
    expect(isScreenPickerCancel(new DOMException("busy", "NotReadableError"))).toBe(false);
    expect(isScreenPickerCancel("NotAllowedError")).toBe(false);

    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: () => {},
      onDeviceError: () => {},
    });
    let failure: unknown = null;
    Object.defineProperty(roomOf(client), "localParticipant", {
      value: {
        setScreenShareEnabled: async () => {
          throw failure;
        },
      },
    });
    failure = new DOMException("Permission dismissed", "NotAllowedError");
    expect(await client.setScreenShareEnabled(true, "text")).toEqual({ ok: false, error: "cancelled" });
    for (const message of [
      "Permission denied",
      "Permission denied by system",
      "The request is not allowed",
    ]) {
      failure = new DOMException(message, "NotAllowedError");
      expect(await client.setScreenShareEnabled(true, "text")).toEqual({
        ok: false,
        error: "permission_denied",
      });
    }
  });

  test("setSubscription controls remote ScreenShare track subscription", () => {
    const client = new LiveKitMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: () => {},
      onDeviceError: () => {},
    });
    const screenSubs: boolean[] = [];
    const screen = { setSubscribed: (v: boolean) => screenSubs.push(v) };
    const participant = {
      identity: "u1",
      getTrackPublication: (s: Track.Source) => (s === Track.Source.ScreenShare ? screen : undefined),
    };
    const room = roomOf(client) as unknown as { remoteParticipants: Map<string, unknown> };
    Object.defineProperty(room, "remoteParticipants", { value: new Map([["u1", participant]]) });
    client.setSubscription("u1", { audio: true, video: false, screenShare: true });
    client.setSubscription("u1", { audio: true, video: false, screenShare: false });
    expect(screenSubs).toEqual([true, false]);
  });
});

describe("LiveKitMediaClient camera background (F-MED-04)", () => {
  const events = {
    onParticipantsChanged: () => {},
    onDisconnected: () => {},
    onNetworkChanged: () => {},
    onDeviceError: () => {},
  };

  test("every quality captures at 30 FPS with a background, so 24 FPS can be reached", () => {
    for (const quality of ["auto", "saver", "standard", "high"] as const) {
      const plain = cameraPlanOf(quality).capture.resolution;
      const { resolution } = cameraCaptureOf(quality, { kind: "blur", level: "light" });
      expect(resolution).toMatchObject({ width: plain?.width, height: plain?.height, frameRate: 30 });
      expect(cameraCaptureOf(quality, null)).toEqual(cameraPlanOf(quality).capture);
    }
  });

  test("choosing a background with the camera off opens nothing", async () => {
    const client = new LiveKitMediaClient(events);
    expect(await client.setCameraBackground({ kind: "blur", level: "strong" })).toEqual({ ok: true });
    expect(client.localCameraStream()).toBeNull();
  });
});
