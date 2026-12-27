import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Window } from "happy-dom";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { act, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpaceError } from "#src/app/s/[spaceId]/_components/space-error.tsx";
import { WorldMap } from "#src/app/s/[spaceId]/_components/world-map.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { supportsWebGl } from "#src/lib/world/webgl-support.ts";

const documentWith = (contexts: string[]) =>
  ({
    createElement: () => ({ getContext: (name: string) => (contexts.includes(name) ? {} : null) }),
  }) as unknown as Document;

test("WebGL 2 or WebGL 1 is enough", () => {
  expect(supportsWebGl(documentWith(["webgl2"]))).toBe(true);
  expect(supportsWebGl(documentWith(["webgl"]))).toBe(true);
  expect(supportsWebGl(documentWith(["2d"]))).toBe(false);
});

test("the map reports a browser without WebGL", async () => {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "Event"])
    define(name, name === "window" ? browser : Reflect.get(browser, name));
  define("IS_REACT_ACT_ENVIRONMENT", true);
  const original = api.settings;
  api.settings = () => new Promise(() => {});
  const client = new QueryClient();
  const failures: string[] = [];
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <WorldMap
            model={new WorldModel()}
            templateKey="team_office"
            canvasRef={createRef()}
            viewRef={createRef()}
            onMapTap={() => {}}
            onFail={(kind) => failures.push(kind)}
            pingArmed={false}
          />
        </QueryClientProvider>,
      ),
    );
    expect(failures).toEqual(["unsupported_browser"]);
  } finally {
    await act(async () => root.unmount());
    api.settings = original;
    client.clear();
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

test("the unsupported browser message is the one in spec 11", () => {
  const client = new QueryClient();
  const router = { push: () => {} } as unknown as AppRouterInstance;
  const html = renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <QueryClientProvider client={client}>
        <SpaceError kind="unsupported_browser" spaceId="s1" />
      </QueryClientProvider>
    </AppRouterContext.Provider>,
  );
  expect(html).toContain(
    "Trình duyệt này không vẽ được bản đồ. Bật tăng tốc phần cứng hoặc dùng Chrome, Edge, Firefox, Safari mới",
  );
});
