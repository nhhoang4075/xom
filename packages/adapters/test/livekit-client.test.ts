import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { RoomEvent, Track } from "livekit-client";
import { LiveKitMediaClient } from "#src/media/livekit-client.ts";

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
