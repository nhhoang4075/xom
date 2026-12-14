import { expect, mock, test } from "bun:test";
import type { RadioControl, RadioPlaylist } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

test("selecting a radio track sends only its ID and keeps management actions separate", async () => {
  const browser = new Window({ url: "http://localhost" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    Element: browser.Element,
    Node: browser.Node,
    NodeFilter: browser.NodeFilter,
    MutationObserver: browser.MutationObserver,
    CustomEvent: browser.CustomEvent,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const { createRoot } = await import("react-dom/client");
  const { RadioPlaylistControls } = await import(
    "#src/app/s/[spaceId]/_components/radio-playlist-controls.tsx"
  );
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const trackId = "0198b000-0000-7000-8000-000000000001";
  const discTrackId = "0198b000-0000-7000-8000-000000000002";
  const playlist: RadioPlaylist = {
    playlistRevision: "a".repeat(32),
    items: [
      { kind: "built_in", title: "Chill Lofi", trackId: "chill-lofi", durationMs: 137484, position: 0 },
      { kind: "uploaded", title: "Piano", trackId, durationMs: 24000, position: 1, mimeType: "audio/mpeg" },
      {
        kind: "disc",
        discId: "0198b000-0000-7000-8000-000000000003",
        trackId: discTrackId,
        title: "Discoverer",
        artist: "Oleg Mazur",
        durationMs: 165183,
        position: 2,
      },
    ],
  };
  const calls: RadioControl[] = [];
  const render = async (playing: boolean, canManage: boolean, playlistReady = true) => {
    await act(async () =>
      root.render(
        <RadioPlaylistControls
          spaceId="test"
          playlist={playlist}
          worldRevision={playlist.playlistRevision}
          currentTrackId={playing ? trackId : null}
          canManage={canManage}
          playing={playing}
          elapsedMs={0}
          playlistReady={playlistReady}
          repeatMode="all"
          volume={40}
          pending={false}
          onClose={() => {}}
          onChange={() => {}}
          onVolume={() => {}}
          onToggle={() => {}}
          onControl={(action) => calls.push(action)}
          playlistError={false}
        />,
      ),
    );
  };
  const click = async (title: string) => {
    const node = [...host.querySelectorAll("li button")].find((button) =>
      button.textContent?.includes(title),
    );
    if (!(node instanceof HTMLElement)) throw new Error("Missing playable track");
    await act(async () => node.click());
  };
  try {
    await render(false, false);
    await click("Piano");
    expect(calls).toEqual([{ action: "select", trackId }]);
    await render(true, true);
    await click("Piano");
    const menu = host.querySelector<HTMLButtonElement>('button[aria-label="Thao tác với Piano"]');
    expect(menu).toBeTruthy();
    await act(async () => menu?.click());
    expect(calls).toHaveLength(1);
    await click("Chill Lofi");
    expect(calls[1]).toEqual({ action: "select", trackId: "chill-lofi" });
    await render(false, true, false);
    await click("Piano");
    expect(calls).toHaveLength(2);
    expect(host.textContent).toContain("1 / 20 bài nhạc riêng");
    await render(false, false);
    await click("Discoverer");
    expect(calls[2]).toEqual({ action: "select", trackId: discTrackId });
  } finally {
    await act(async () => root.unmount());
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
