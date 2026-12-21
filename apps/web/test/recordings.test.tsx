import { expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RecordingDto } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, type ReactNode, useLayoutEffect } from "react";
import { accessTokens } from "#src/lib/api/client.ts";
import { WorldModel } from "#src/lib/world/model.ts";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

async function mount() {
  const browser = new Window({ url: "http://localhost:3000" });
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
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (view: ReactNode) => {
    await act(async () => root.render(view));
  };
  const click = async (selector: string) => {
    const btn = document.querySelector<HTMLElement>(selector);
    if (!btn) throw new Error(`Missing ${selector} in ${document.body.textContent}`);
    await act(async () => btn.click());
  };
  const close = async () => {
    await act(async () => root.unmount());
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  };
  return { render, click, close };
}

const spaceId = Bun.randomUUIDv7(),
  userId = Bun.randomUUIDv7(),
  zoneId = Bun.randomUUIDv7();
const item = { zoneId, spaceItemId: Bun.randomUUIDv7() };
const recording = {
  recordingId: Bun.randomUUIDv7(),
  byUserId: Bun.randomUUIDv7(),
  startedAt: null,
  status: "pending" as const,
};
const ask = {
  type: "recorder:consent_requested" as const,
  ...item,
  byUserId: recording.byUserId,
  recordingId: recording.recordingId,
  expiresAt: 61000,
  t: 1000,
};
const state = { type: "recorder:state" as const, ...item, recording, reason: null, t: 1000 };

test("consent is explicit, timed and scoped to the recording, including a late refusal", async () => {
  const dom = await mount();
  try {
    const { RecorderNotices } = await import("#src/app/s/[spaceId]/_components/recorder-notices.tsx");
    const model = new WorldModel();
    model.selfUserId = userId;
    const answers: [string, boolean][] = [];
    const draw = (now = 1000, connected = true) =>
      dom.render(
        <RecorderNotices
          model={model}
          connected={connected}
          now={now}
          pendingStopSpaceItemIds={new Set()}
          onStop={() => {}}
          onAnswer={(req, accept) => {
            answers.push([req.recordingId, accept]);
            model.recordingPrompt = null;
          }}
        />,
      );
    model.apply(state, 0);
    model.apply(ask, 0);
    await draw(500);
    expect(document.body.textContent).toContain("60 giây");
    expect(document.body.textContent).toContain("30 ngày");
    expect(document.body.textContent).not.toContain("REC");
    expect(answers).toHaveLength(0);
    await dom.click(".xom-dialog-actions button:last-child");
    expect(answers).toEqual([[recording.recordingId, true]]);
    model.apply({ ...state, recording: { ...recording, status: "recording", startedAt: 2000 } }, 1);
    await draw();
    expect(document.body.textContent).toContain("REC");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    model.apply({ type: "zone:blocked", zoneId, reason: "recording", canKnock: false, t: 3000 }, 2);
    model.apply({ ...ask, t: 3000, expiresAt: 63000 }, 2);
    await draw(3000);
    expect(document.body.textContent).toContain("bạn sẽ ở ngoài");
    await dom.click(".xom-dialog-actions button:first-child");
    expect(answers.at(-1)).toEqual([recording.recordingId, false]);
    await draw(4000);
    expect(document.body.textContent).toContain("REC");
    expect(model.selfZoneId).toBeNull();
    model.apply(ask, 3);
    await draw(60000, false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await draw(61000);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(answers).toHaveLength(2);
    model.apply({ ...state, recording: null, reason: "stopped" }, 4);
    await draw();
    expect(document.body.textContent).not.toContain("REC");
  } finally {
    await dom.close();
  }
});

test("stop control is limited to the starter and Owner/Admin during a live recording", async () => {
  const dom = await mount();
  try {
    const { RecorderNotices } = await import("#src/app/s/[spaceId]/_components/recorder-notices.tsx");
    const stops: string[] = [];
    const draw = (role: string, viewerId: string, status: "pending" | "recording" = "recording") => {
      const model = new WorldModel();
      model.selfUserId = viewerId;
      model.role = role;
      model.apply(
        {
          ...state,
          recording: { ...recording, status, byUserId: recording.byUserId },
        },
        0,
      );
      return dom.render(
        <RecorderNotices
          model={model}
          now={1000}
          connected={false}
          pendingStopSpaceItemIds={new Set()}
          onStop={(spaceItemId) => stops.push(spaceItemId)}
          onAnswer={() => {}}
        />,
      );
    };
    await draw("member", userId);
    expect(document.querySelector('[aria-label="Dừng ghi hình"]')).toBeNull();
    await draw("member", recording.byUserId);
    const stop = document.querySelector<HTMLButtonElement>('[aria-label="Dừng ghi hình"]');
    expect(stop?.textContent).toBe("");
    expect(stop?.getAttribute("data-size")).toBe("sm");
    await dom.click('[aria-label="Dừng ghi hình"]');
    expect(stops).toEqual([item.spaceItemId]);
    await draw("owner", userId);
    expect(document.querySelector('[aria-label="Dừng ghi hình"]')).not.toBeNull();
    await draw("admin", userId);
    expect(document.querySelector('[aria-label="Dừng ghi hình"]')).not.toBeNull();
    await draw("owner", userId, "pending");
    expect(document.querySelector('[aria-label="Dừng ghi hình"]')).toBeNull();
  } finally {
    await dom.close();
  }
});

const dto: RecordingDto = {
  status: "ready",
  spaceId,
  zoneId,
  recordingId: recording.recordingId,
  zoneName: "Meeting B",
  startedBy: null,
  durationMs: 7200000,
  sizeBytes: 1024,
  startedAt: "2026-12-01T09:00:00.000Z",
  endedAt: "2026-12-01T11:00:00.000Z",
  expiresAt: "2026-12-31T11:00:00.000Z",
};

async function settle() {
  for (let i = 0; i < 3; i++)
    await act(async () => {
      await Bun.sleep(5);
    });
}

test("recordings panel uses authenticated HTTP, hides guest data and opens only a fresh signed MP4", async () => {
  const dom = await mount();
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const original = globalThis.fetch;
  const calls: string[] = [],
    clicked: string[] = [];
  const signed = "https://storage.test/fixture.mp4?sig=synthetic";
  let status = 200;
  let expiresIn = 300000;
  const listPath = `/v1/spaces/${spaceId}/recordings`;
  const downloadPath = `/v1/recordings/${dto.recordingId}/download`;
  const listeners = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "A") {
      e.preventDefault();
      clicked.push((target as HTMLAnchorElement).href);
    }
  };
  document.addEventListener("click", listeners);
  try {
    accessTokens.set({
      accessToken: "synthetic",
      accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
    globalThis.fetch = (async (input, init) => {
      const url = new URL(String(input));
      const path = url.pathname + url.search;
      calls.push(path);
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer synthetic");
      if (status !== 200) return Response.json({ error: { code: "forbidden" } }, { status });
      if (path === listPath) return Response.json({ items: [dto], nextCursor: "more+rows" });
      if (path === `${listPath}?cursor=more%2Brows`)
        return Response.json({
          items: [{ ...dto, recordingId: Bun.randomUUIDv7(), zoneName: "Meeting C" }],
          nextCursor: null,
        });
      if (path === downloadPath)
        return Response.json({ url: signed, expiresAt: new Date(Date.now() + expiresIn).toISOString() });
      throw new Error(`Unexpected request ${path}`);
    }) as typeof fetch;
    const { RecordingsPanel } = await import("#src/app/s/[spaceId]/_components/recordings-panel.tsx");
    const { ToastProvider } = await import("#src/providers/toast.tsx");
    const draw = (role: string) =>
      dom.render(
        <QueryClientProvider client={query}>
          <ToastProvider>
            <RecordingsPanel myRole={role} spaceId={spaceId} userId={userId} />
          </ToastProvider>
        </QueryClientProvider>,
      );
    await draw("guest");
    expect(document.body.textContent).toContain("Chỉ thành viên");
    expect(calls).toHaveLength(0);
    await draw("member");
    await settle();
    expect(calls).toEqual([listPath]);
    expect(document.body.textContent).toContain("Thành viên cũ");
    expect(document.body.textContent).toContain("02:00:00");
    await dom.click("div > ul + button");
    await settle();
    expect(document.body.textContent).toContain("Meeting C");
    const download = 'button[aria-label^="Tải bản ghi Meeting B"]';
    await dom.click(download);
    expect(calls.at(-1)).toBe(downloadPath);
    expect(clicked).toEqual([signed]);
    expect(document.body.innerHTML).not.toContain(signed);
    expiresIn = -1;
    await dom.click(download);
    expect(document.body.textContent).toContain("Không tải được bản ghi");
    expect(clicked).toEqual([signed]);
    status = 404;
    await dom.click(download);
    expect(document.body.textContent).toContain("không còn khả dụng");
    status = 403;
    await dom.click(download);
    expect(document.body.textContent).toContain("Chỉ thành viên");
    expect(document.body.textContent).not.toContain("Meeting B");
    expect(clicked).toEqual([signed]);
  } finally {
    globalThis.fetch = original;
    accessTokens.clear();
    document.removeEventListener("click", listeners);
    await dom.close();
    query.clear();
  }
});

test("pending requests skip the requester and ignore mismatched or departed occupants", () => {
  const model = new WorldModel();
  model.selfUserId = userId;
  model.apply({ ...state, recording: { ...recording, byUserId: userId } }, 0);
  model.apply({ ...ask, byUserId: userId }, 0);
  expect(model.recordingPrompt).toBeNull();
  model.apply(state, 1);
  model.apply({ ...ask, recordingId: Bun.randomUUIDv7() }, 2);
  expect(model.recordingPrompt).toBeNull();
  model.apply(ask, 3);
  expect(model.recordingPrompt?.recordingId).toBe(ask.recordingId);
  model.apply({ type: "zone:left", userId, zoneId, t: 2000 }, 4);
  expect(model.recordingPrompt).toBeNull();
});

test("list reports an error, retries to an empty page and hides metadata when access is denied", async () => {
  const dom = await mount();
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const original = globalThis.fetch;
  let status = 500;
  try {
    globalThis.fetch = (async (_input: RequestInfo | URL) =>
      Response.json(status === 200 ? { items: [], nextCursor: null } : { error: { code: "forbidden" } }, {
        status,
      })) as typeof fetch;
    const { RecordingsPanel } = await import("#src/app/s/[spaceId]/_components/recordings-panel.tsx");
    const { ToastProvider } = await import("#src/providers/toast.tsx");
    await dom.render(
      <QueryClientProvider client={query}>
        <ToastProvider>
          <RecordingsPanel userId={userId} spaceId={spaceId} myRole="admin" />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await settle();
    expect(document.body.textContent).toContain("Không tải được danh sách");
    status = 200;
    await dom.click('[role="alert"] button');
    await settle();
    expect(document.body.textContent).toContain("Chưa có bản ghi");
    status = 403;
    await dom.click("button");
    await settle();
    expect(document.body.textContent).toContain("Chỉ thành viên");
    expect(document.querySelector("button")).toBeNull();
  } finally {
    globalThis.fetch = original;
    await dom.close();
    query.clear();
  }
});

test("only owner and admin see the delete button and the delete waits for the confirmation", async () => {
  const dom = await mount();
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const original = globalThis.fetch;
  const calls: string[] = [];
  const listPath = `/v1/spaces/${spaceId}/recordings`;
  const row = {
    recordingId: Bun.randomUUIDv7(),
    status: "ready",
    spaceId,
    zoneId,
    zoneName: "Meeting D",
    startedBy: null,
    startedAt: "2026-12-01T09:00:00.000Z",
    endedAt: "2026-12-01T11:00:00.000Z",
    durationMs: 7200000,
    sizeBytes: 1000,
    expiresAt: "2026-12-31T11:00:00.000Z",
  } satisfies RecordingDto;
  try {
    accessTokens.set({
      accessToken: "synthetic",
      accessTokenExpiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
    globalThis.fetch = (async (input, init) => {
      const url = new URL(String(input));
      calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
      if (url.pathname === listPath) return Response.json({ items: [row], nextCursor: null });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const { RecordingsPanel } = await import("#src/app/s/[spaceId]/_components/recordings-panel.tsx");
    const { ToastProvider } = await import("#src/providers/toast.tsx");
    const draw = (role: string) =>
      dom.render(
        <QueryClientProvider client={query}>
          <ToastProvider>
            <RecordingsPanel myRole={role} spaceId={spaceId} userId={userId} />
          </ToastProvider>
        </QueryClientProvider>,
      );
    await draw("member");
    await settle();
    expect(document.querySelector('button[aria-label^="Xoá bản ghi"]')).toBeNull();
    await draw("admin");
    await settle();
    await dom.click('button[aria-label^="Xoá bản ghi"]');
    await settle();
    expect(calls.some((call) => call.startsWith("DELETE"))).toBe(false);
    await dom.click(".xom-dialog-actions button:last-child");
    await settle();
    expect(calls).toContain(`DELETE /v1/recordings/${row.recordingId}`);
  } finally {
    globalThis.fetch = original;
    accessTokens.clear();
    await dom.close();
    query.clear();
  }
});
