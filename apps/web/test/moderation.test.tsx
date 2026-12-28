import { afterEach, beforeEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const lan = {
  userId: "0194ef12-9a6b-7b39-ae29-31e62581c26f",
  handle: "lan",
  displayName: "Lan",
  photoKey: null,
};
const vy = {
  userId: "0194ef12-9a6b-7b39-ae29-31e62581c270",
  handle: "vy",
  displayName: "Vy",
  photoKey: null,
};
const now = new Date().toISOString();
const report = {
  reportId: "0194ef12-9a6b-7b39-ae29-31e62581c271",
  targetKind: "post",
  targetId: "0194ef12-9a6b-7b39-ae29-31e62581c272",
  spaceId,
  reason: "harassment",
  note: null,
  targetPreview: { author: lan, text: "Bài viết khó chịu" },
  reporter: vy,
  state: "open",
  createdAt: now,
  resolvedAt: null,
};
const ban = { user: lan, bannedBy: vy, reason: "Spam", createdAt: now };

const descriptors = new Map<string, PropertyDescriptor | undefined>();
const originalFetch = globalThis.fetch;
let browser: Window;
let root: Root | undefined;
let container: ReturnType<Window["document"]["createElement"]>;
let calls: string[] = [];

beforeEach(() => {
  browser = new Window({ url: "http://localhost:3000" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLFormElement: browser.HTMLFormElement,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  calls = [];
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  await new Promise((resolve) => setTimeout(resolve, 0));
  browser.happyDOM.abort();
  globalThis.fetch = originalFetch;
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  descriptors.clear();
});

function answer(handler: (method: string, path: string) => Response | Promise<Response>) {
  globalThis.fetch = (async (input, init) => {
    const method = init?.method ?? "GET";
    const path = new URL(String(input)).pathname.replace(/^\/v1/, "");
    calls.push(`${method} ${path}`);
    return handler(method, path);
  }) as typeof fetch;
}

async function render(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  container = browser.document.createElement("div");
  browser.document.body.append(container);
  root = createRoot(container as unknown as Element);
  await act(async () => {
    root?.render(
      <QueryProvider>
        <ToastProvider>{node}</ToastProvider>
      </QueryProvider>,
    );
  });
}

async function until(done: () => boolean) {
  const end = Date.now() + 2000;
  while (!done()) {
    if (Date.now() > end) throw new Error(`timed out: ${container.textContent}`);
    await act(async () => {
      await Bun.sleep(5);
    });
  }
}

const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
const click = (label: string) => act(async () => button(label)?.click());
const shows = (text: string) => container.textContent.includes(text);

test("dismissing a report waits for the server before it leaves the list", async () => {
  let resolved = false;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  answer(async (method) => {
    if (method === "PATCH") {
      await gate;
      resolved = true;
      return Response.json({ ...report, state: "dismissed", resolvedAt: now });
    }
    return Response.json({ items: resolved ? [] : [report], nextCursor: null });
  });
  const { AdminReports } = await import("#src/app/s/[spaceId]/admin/_components/admin-reports.tsx");
  await render(<AdminReports spaceId={spaceId} queryKey={["reports-a"]} />);
  await until(() => shows("Bài đăng của Lan"));
  expect(shows("Bài viết khó chịu")).toBe(true);
  expect(shows("Quấy rối")).toBe(true);

  await click("Bỏ qua: Bài đăng của Lan");
  await until(() => button("Gỡ nội dung: Bài đăng của Lan")?.disabled === true);
  expect(calls).toContain(`PATCH /reports/${report.reportId}`);
  expect(shows("Bài đăng của Lan")).toBe(true);
  release();
  await until(() => shows("Không có báo cáo nào đang chờ xử lý."));
});

test("content that is gone can only be dismissed", async () => {
  answer(() => Response.json({ items: [{ ...report, targetPreview: null }], nextCursor: null }));
  const { AdminReports } = await import("#src/app/s/[spaceId]/admin/_components/admin-reports.tsx");
  await render(<AdminReports spaceId={spaceId} queryKey={["reports-b"]} />);
  await until(() => shows("Bài đăng không còn nữa"));
  expect(button("Bỏ qua: Bài đăng không còn nữa")).toBeDefined();
  expect(button("Gỡ nội dung: Bài đăng không còn nữa")).toBeUndefined();
});

test("the ban list shows who, why and by whom, and lifts a ban", async () => {
  let lifted = false;
  answer((method) => {
    if (method === "DELETE") {
      lifted = true;
      return new Response(null, { status: 204 });
    }
    return Response.json({ items: lifted ? [] : [ban], nextCursor: null });
  });
  const { AdminBans } = await import("#src/app/s/[spaceId]/admin/_components/admin-bans.tsx");
  await render(<AdminBans spaceId={spaceId} queryKey={["bans"]} />);
  await until(() => shows("Lý do: Spam"));
  expect(shows("Vy cấm ngày")).toBe(true);
  await click("Bỏ cấm Lan");
  await until(() => shows("Không có ai bị cấm khỏi xóm."));
  expect(calls).toContain(`DELETE /spaces/${spaceId}/bans/${lan.userId}`);
});
