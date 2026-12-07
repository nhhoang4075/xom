import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UpdateUserSettingsRequest, UserSettings } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { AppearanceSection } from "#src/app/settings/_components/appearance-section.tsx";
import { useOptimisticPatch } from "#src/hooks/use-optimistic-patch.ts";
import { applyAccountDisplaySettings } from "#src/lib/theme.ts";
import { ToastProvider } from "#src/providers/toast.tsx";

const initialSettings = {
  version: 1,
  revision: 1,
  theme: "light",
  locale: "vi",
  timeZone: "Asia/Ho_Chi_Minh",
  reducedMotion: "system",
} as UserSettings;

const originalDescriptors = new Map<string, PropertyDescriptor | undefined>();
let browser: Window | undefined;
let cookie = "";

afterEach(async () => {
  browser?.happyDOM.abort();
  browser = undefined;
  for (const [name, descriptor] of originalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  originalDescriptors.clear();
  cookie = "";
});

test("appearance applies optimistic theme immediately and rolls back on save error", async () => {
  browser = new Window({ url: "http://localhost:3000" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLFormElement: browser.HTMLFormElement,
    DocumentFragment: browser.DocumentFragment,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    originalDescriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  Object.defineProperty(browser.document, "cookie", {
    configurable: true,
    get: () => cookie,
    set: (value: string) => {
      cookie = value;
    },
  });

  applyAccountDisplaySettings({ theme: "light", reducedMotion: "system" });

  let rejectSave: ((error: Error) => void) | undefined;
  const saveResult = new Promise<UserSettings>((_resolve, reject) => {
    rejectSave = reject;
  });

  function SettingsHarness() {
    const { value, update } = useOptimisticPatch<UserSettings, UpdateUserSettingsRequest>({
      queryKey: ["me", "settings"],
      load: async () => initialSettings,
      apply: (base, patch) => ({ ...base, ...patch }) as UserSettings,
      save: () => saveResult,
    });

    return value ? <AppearanceSection settings={value} saveSettingChange={update} /> : null;
  }

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const [{ createRoot }] = await Promise.all([import("react-dom/client")]);
  const root = createRoot(container as unknown as Element);

  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <ToastProvider>
            <SettingsHarness />
          </ToastProvider>
        </QueryClientProvider>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const darkTheme = container.querySelector('input[type="radio"][value="dark"]') as HTMLInputElement | null;
    expect(darkTheme).not.toBeNull();
    if (!darkTheme) throw new Error("Theme control was not rendered");
    await act(async () => {
      darkTheme.click();
    });

    expect(browser.document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(cookie).toBe("xom_theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Secure");

    await act(async () => {
      rejectSave?.(new Error("save failed"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(browser.document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(cookie).toBe("xom_theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    client.clear();
  }
});
