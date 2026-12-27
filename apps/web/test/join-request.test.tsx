import { afterEach, beforeEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";

const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const pending = {
  joinRequestId: "0194ef12-9a6b-7b39-ae29-31e62581c26e",
  spaceId,
  user: { userId: "0194ef12-9a6b-7b39-ae29-31e62581c26f", handle: "lan", displayName: "Lan", photoKey: null },
  state: "pending",
  createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  resolvedAt: null,
  resolvedBy: null,
};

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

const missing = () => Response.json({ error: { code: "not_found", message: "Không có" } }, { status: 404 });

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

test("asking shows the waiting state with its age, and cancelling offers to ask again", async () => {
  answer((method) => {
    if (method === "POST") return Response.json(pending, { status: 201 });
    if (method === "DELETE") return new Response(null, { status: 204 });
    return missing();
  });
  const { JoinRequestAction } = await import("#src/components/join-request-action.tsx");
  await render(<JoinRequestAction spaceId={spaceId} />);
  await until(() => button("Xin tham gia")?.disabled === false);

  await click("Xin tham gia");
  await until(() => shows("Đang chờ duyệt"));
  expect(shows("đã gửi 3 ngày trước")).toBe(true);
  expect(calls).toContain(`POST /spaces/${spaceId}/join-requests`);

  await click("Huỷ yêu cầu");
  await until(() => shows("Xin tham gia"));
  expect(calls).toContain(`DELETE /join-requests/${pending.joinRequestId}`);
});

test("the admin tab waits for the server before a request leaves the list", async () => {
  let resolved = false;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  answer(async (method) => {
    if (method === "PATCH") {
      await gate;
      resolved = true;
      return Response.json({ ...pending, state: "approved" });
    }
    return Response.json({ items: resolved ? [] : [pending], nextCursor: null });
  });
  const { AdminJoinRequests } = await import(
    "#src/app/s/[spaceId]/admin/_components/admin-join-requests.tsx"
  );
  await render(<AdminJoinRequests spaceId={spaceId} adminKey={["a"]} queryKey={["a", "joinRequests"]} />);
  await until(() => shows("Lan"));

  await click("Chấp nhận Lan");
  await until(() => button("Từ chối Lan")?.disabled === true);
  expect(calls).toContain(`PATCH /join-requests/${pending.joinRequestId}`);
  expect(shows("Lan")).toBe(true);
  release();
  await until(() => shows("Không có yêu cầu nào đang chờ duyệt."));
});

test("a full xóm keeps the request in the list and shows why", async () => {
  answer((method) =>
    method === "PATCH"
      ? Response.json(
          { error: { code: "quota_exceeded", message: "Xóm đã đủ số thành viên tối đa." } },
          { status: 409 },
        )
      : Response.json({ items: [pending], nextCursor: null }),
  );
  const { AdminJoinRequests } = await import(
    "#src/app/s/[spaceId]/admin/_components/admin-join-requests.tsx"
  );
  await render(<AdminJoinRequests spaceId={spaceId} adminKey={["b"]} queryKey={["b", "joinRequests"]} />);
  await until(() => shows("Lan"));
  await click("Chấp nhận Lan");
  await until(() => shows("Xóm đã đủ số thành viên tối đa."));
  expect(shows("Lan")).toBe(true);
});
