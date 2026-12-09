import { describe, expect, test } from "bun:test";
import { colourOf, createFakeMediaClientFactory, FakeMediaClient } from "#src/media/fake-client.ts";

const noop = { onParticipantsChanged() {}, onDisconnected() {}, onNetworkChanged() {}, onDeviceError() {} };

describe("FakeMediaClient", () => {
  test("lists simulated people with their subscriptions", async () => {
    const { factory, clients } = createFakeMediaClientFactory();
    const client = factory(noop);
    await client.connect({ url: "wss://x", token: "t" });
    clients[0]?.joinRemote({ userId: "u1", name: "Lan", cameraOn: true });
    client.setSubscription("u1", { audio: true, video: false });
    expect(client.participants()).toEqual([
      {
        userId: "u1",
        name: "Lan",
        speaking: false,
        micOn: false,
        cameraOn: true,
        audioSubscribed: true,
        videoSubscribed: false,
      },
    ]);
  });
  test("draws a coloured box with the name", () => {
    const { factory, clients } = createFakeMediaClientFactory();
    const client = factory(noop);
    clients[0]?.joinRemote({ userId: "u1", name: "Lan" });
    const target = { style: { backgroundColor: "" }, textContent: null as string | null };
    const detach = client.attachVideo("u1", target);
    expect(target.textContent).toBe("Lan");
    expect(target.style.backgroundColor).toBe(colourOf("u1"));
    detach();
    expect(target.textContent).toBeNull();
  });
  test("reports a device error", async () => {
    const seen: string[] = [];
    const { factory } = createFakeMediaClientFactory({ deviceErrors: { microphone: "permission_denied" } });
    const client = factory({ ...noop, onDeviceError: (kind, error) => seen.push(`${kind}:${error}`) });
    expect(await client.setMicEnabled(true)).toEqual({ ok: false, error: "permission_denied" });
    expect(seen).toEqual(["microphone:permission_denied"]);
  });
});

describe("FakeMediaClient call quality", () => {
  test("records send quality, receive quality and lets a test set the network", async () => {
    const seen: string[] = [];
    const client = new FakeMediaClient({
      onParticipantsChanged: () => {},
      onDisconnected: () => {},
      onNetworkChanged: (q) => seen.push(q),
      onDeviceError: () => {},
    });
    await client.setSendQuality("standard");
    client.setReceiveVideoQuality("low");
    client.setNetwork("poor");
    expect(client.sendQualities).toEqual(["standard"]);
    expect(client.receiveVideoQuality).toBe("low");
    expect(seen).toEqual(["poor"]);
  });
});
