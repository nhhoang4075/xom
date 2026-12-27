import { afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UserSettings } from "@xom/protocol";
import type { WorldViewSource } from "@xom/world-view";
import { Window } from "happy-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { act } from "react";
import { DisplaySection } from "#src/app/settings/_components/display-section.tsx";
import { useAccountSettings } from "#src/hooks/use-account-settings.ts";
import { useWorldViewSource } from "#src/hooks/use-world-view-source.ts";
import { ACCOUNT_SETTINGS_CHANNEL } from "#src/lib/account-settings-channel.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { AuthProvider } from "#src/providers/auth.tsx";
import { DisplaySettingsSync } from "#src/providers/display-settings-sync.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";

const originals = new Map<string, PropertyDescriptor | undefined>();
let browser: Window;
let otherTab: BroadcastChannel;
let server: UserSettings;

function setGlobal(name: string, value: unknown) {
  if (!originals.has(name)) originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

beforeEach(() => {
  browser = new Window({ url: "http://localhost:3000" });
  for (const name of [
    "document",
    "navigator",
    "HTMLElement",
    "HTMLFormElement",
    "DocumentFragment",
    "Node",
    "MutationObserver",
  ] as const)
    setGlobal(name, browser[name]);
  setGlobal("window", browser);
  setGlobal("getComputedStyle", browser.getComputedStyle.bind(browser));
  setGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  server = {
    revision: 1,
    theme: "light",
    reducedMotion: "system",
    display: { showChatBubbles: true, showNamesAtMidZoom: true },
  } as UserSettings;
  setGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), "http://localhost:3000").pathname;
    if (path.endsWith("/auth/refresh")) return json({ accessToken: "token", user: { userId: "me" } });
    if (init?.method === "PATCH") {
      const { display } = JSON.parse(String(init.body));
      server = { ...server, revision: server.revision + 1, display: { ...server.display, ...display } };
    }
    return json(server);
  });
  otherTab = new BroadcastChannel(ACCOUNT_SETTINGS_CHANNEL);
});

afterEach(() => {
  otherTab.close();
  browser.happyDOM.abort();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  originals.clear();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 30))));

function click(container: ReturnType<Window["document"]["createElement"]>, selector: string) {
  const control = container.querySelector(selector) as unknown as HTMLElement | null;
  if (!control) throw new Error(`Missing control ${selector}`);
  control.click();
}

async function openMap() {
  const model = new WorldModel();
  const sources = new Set<WorldViewSource>();
  function OpenMap() {
    sources.add(useWorldViewSource(model));
    const { settings, save } = useAccountSettings();
    return settings ? <DisplaySection settings={settings} saveSettingChange={save} /> : null;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AppRouterContext.Provider value={{} as never}>
            <AuthProvider>
              <DisplaySettingsSync />
              <OpenMap />
            </AuthProvider>
          </AppRouterContext.Provider>
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
  const source = () => {
    expect(sources.size).toBe(1);
    return [...sources][0] as WorldViewSource;
  };
  const close = async () => {
    await act(async () => root.unmount());
    client.clear();
  };
  return { container, source, close };
}

test("each switch changes what the open map reads, on the same view source", async () => {
  const { container, source, close } = await openMap();
  try {
    expect(source().display()).toEqual({ showChatBubbles: true, showNamesAtMidZoom: true });
    await act(async () => click(container, '[role="switch"]'));
    await settle();
    expect(source().display()).toEqual({ showChatBubbles: false, showNamesAtMidZoom: true });
    await act(async () => click(container, 'input[value="hide"]'));
    await settle();
    expect(source().display()).toEqual({ showChatBubbles: false, showNamesAtMidZoom: false });
  } finally {
    await close();
  }
});

test("a save in another tab reaches the open map", async () => {
  const { source, close } = await openMap();
  try {
    server = { ...server, revision: 2, display: { showChatBubbles: false, showNamesAtMidZoom: false } };
    otherTab.postMessage("saved");
    await settle();
    expect(source().display()).toEqual({ showChatBubbles: false, showNamesAtMidZoom: false });
  } finally {
    await close();
  }
});

test("the world view reads the current reduced-motion preference", async () => {
  const { source, close } = await openMap();
  try {
    expect(source().reducedMotion()).toBe(false);
    server = { ...server, reducedMotion: "on" };
    otherTab.postMessage("saved");
    await settle();
    expect(source().reducedMotion()).toBe(true);
    server = { ...server, reducedMotion: "off" };
    otherTab.postMessage("saved");
    await settle();
    expect(source().reducedMotion()).toBe(false);
  } finally {
    await close();
  }
});

test("saving here tells the other tabs", async () => {
  const { container, close } = await openMap();
  try {
    const heard: unknown[] = [];
    otherTab.onmessage = (event) => heard.push(event.data);
    await act(async () => click(container, '[role="switch"]'));
    await settle();
    expect(heard).toEqual(["saved"]);
  } finally {
    await close();
  }
});
