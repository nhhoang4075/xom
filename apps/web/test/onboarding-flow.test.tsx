import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Me } from "@xom/protocol";
import { Window } from "happy-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { HANDLE_CHECK_DELAY_MS } from "#src/hooks/use-handle-status.ts";

const originals = new Map<string, PropertyDescriptor | undefined>();
let browser: Window;
let root: Root;
let container: HTMLElement;
let visited: string[];
let requests: { method: string; path: string; body: unknown }[];
let server: Me;

const newUser: Me = {
  userId: "019a0000-0000-7000-8000-000000000001",
  handle: "an_nguyen",
  displayName: "An",
  photoKey: null,
  bio: "",
  affiliation: null,
  skills: [],
  handleChangedAt: null,
  look: {
    body: { itemKey: "body_01" },
    outfit: { itemKey: "outfit_01", variant: "01" },
    hair: { itemKey: "hair_01", variant: "01" },
  },
  email: "an@ex.vn",
  userLevel: 1,
  createdAt: "2026-12-27T00:00:00.000Z",
  needsOnboarding: true,
};

function setGlobal(name: string, value: unknown) {
  if (!originals.has(name)) originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

const answer = (input: unknown, init?: RequestInit): Response => {
  const path = new URL(String(input), "http://localhost:3001").pathname.replace("/v1", "");
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  if (path === "/auth/refresh")
    return Response.json({
      accessToken: "token",
      accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
      user: server,
    });
  if (path === "/invites/CODE")
    return Response.json({ spaceId: "space-1", spaceName: "Nhóm CTDL", memberCount: 5, valid: true });
  if (path === "/invites/CODE/accept") return Response.json({});
  if (!path.startsWith("/me") && !path.startsWith("/users/")) return new Response(null, { status: 404 });
  requests.push({ method, path, body });
  if (path === "/me/look") {
    server = { ...server, look: body.look, needsOnboarding: false };
    return Response.json(server);
  }
  if (path === "/me" && method === "PATCH") {
    if (body.handle === "raced")
      return Response.json({ error: { code: "handle_taken", message: "taken" } }, { status: 409 });
    server = { ...server, ...body };
    return Response.json(server);
  }
  if (path === "/users/minh") return Response.json({ handle: "minh" });
  return Response.json({ error: { code: "not_found", message: "none" } }, { status: 404 });
};

beforeEach(() => {
  browser = new Window({ url: "http://localhost:3000/onboarding" });
  visited = [];
  requests = [];
  server = newUser;
  for (const name of [
    "document",
    "navigator",
    "HTMLElement",
    "HTMLAnchorElement",
    "HTMLFormElement",
    "HTMLInputElement",
    "Element",
    "Node",
    "Event",
    "MutationObserver",
    "getComputedStyle",
  ])
    setGlobal(name, browser[name as keyof Window]);
  setGlobal("window", browser);
  setGlobal("ResizeObserver", browser.ResizeObserver);
  setGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  setGlobal("fetch", async (input: unknown, init?: RequestInit) => answer(input, init));
});

afterEach(async () => {
  await act(async () => root.unmount());
  browser.happyDOM.abort();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  originals.clear();
});

async function settle(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function render(children: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  container = browser.document.createElement("div") as unknown as HTMLElement;
  browser.document.body.append(container as never);
  root = createRoot(container);
  const router = {
    push: (path: string) => visited.push(path),
    replace: (path: string) => visited.push(path),
    prefetch() {},
  } as never;
  await act(async () => root.render(<AppRouterContext value={router}>{children}</AppRouterContext>));
  await settle();
}

async function renderPage(page: ReactNode) {
  const [{ AuthProvider }, { QueryProvider }, { ToastProvider }] = await Promise.all([
    import("#src/providers/auth.tsx"),
    import("#src/providers/query.tsx"),
    import("#src/providers/toast.tsx"),
  ]);
  await render(
    <QueryProvider>
      <AuthProvider>
        <ToastProvider>{page}</ToastProvider>
      </AuthProvider>
    </QueryProvider>,
  );
}

async function openOnboarding(search = "") {
  browser.happyDOM.setURL(`http://localhost:3000/onboarding${search}`);
  const { default: OnboardingPage } = await import("#src/app/onboarding/page.tsx");
  await renderPage(<OnboardingPage />);
}

const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find((element) => element.textContent?.trim() === label);

async function press(label: string) {
  const target = button(label);
  if (!target) throw new Error(`no button "${label}" in: ${container.textContent}`);
  await act(async () => target.click());
  await settle();
}

async function typeHandle(value: string) {
  const input = container.querySelectorAll("input")[1] as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    set?.call(input, value);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  });
  await settle(HANDLE_CHECK_DELAY_MS + 50);
  await settle();
}

const step = () => container.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow");

test("a new user goes through the three steps, skips the photo and lands on the feed", async () => {
  await openOnboarding();
  expect(step()).toBe("1");
  expect(button("Để sau")).toBeUndefined();

  await typeHandle("an_moi");
  expect(container.textContent).toContain("@an_moi dùng được");
  await press("Tiếp tục");
  expect(requests.at(-1)).toEqual({ method: "PATCH", path: "/me", body: { handle: "an_moi" } });

  expect(step()).toBe("2");
  for (const label of ["Trước", "Phải", "Sau", "Trái", "Tông da", "Tóc", "Trang phục", "Ngẫu nhiên"])
    expect(container.innerHTML).toContain(label);
  await press("Ngẫu nhiên");
  await press("Tiếp tục");
  expect(requests.at(-1)).toMatchObject({ method: "PUT", path: "/me/look" });
  expect(server.needsOnboarding).toBe(false);

  expect(step()).toBe("3");
  expect(button("Dùng chân dung nhân vật")).toBeDefined();
  expect(button("Tải ảnh lên")).toBeDefined();
  expect(visited).toEqual([]);
  await press("Bỏ qua");
  expect(visited).toEqual(["/home"]);
});

test("the default look is saved even when nothing was changed", async () => {
  await openOnboarding();
  await press("Tiếp tục");
  expect(requests).toEqual([]);
  await press("Tiếp tục");
  expect(requests).toEqual([{ method: "PUT", path: "/me/look", body: { look: newUser.look } }]);
});

test("a handle that belongs to someone blocks the step, also when only the save finds out", async () => {
  await openOnboarding();
  await typeHandle("minh");
  expect(container.textContent).toContain("Tên người dùng này đã có người dùng.");
  expect(button("Tiếp tục")?.disabled).toBe(true);

  await typeHandle("raced");
  await press("Tiếp tục");
  expect(step()).toBe("1");
  expect(container.textContent).toContain("Tên người dùng này đã có người dùng.");
});

test("from an invite, Để sau goes to the device check and saves nothing", async () => {
  await openOnboarding("?next=%2Fs%2Fspace-1%2Fprejoin");
  await press("Để sau");
  expect(visited).toEqual(["/s/space-1/prejoin"]);
  expect(requests).toEqual([]);
});

test("a user who already has a character is sent on", async () => {
  server = { ...newUser, needsOnboarding: false };
  await openOnboarding();
  expect(visited).toEqual(["/home"]);
});

test("the feed sends a user without a character to onboarding", async () => {
  const { default: HomePage } = await import("#src/app/home/page.tsx");
  await renderPage(<HomePage />);
  expect(visited).toEqual(["/onboarding"]);
});

for (const [needsOnboarding, destination] of [
  [true, "/onboarding?next=%2Fs%2Fspace-1%2Fprejoin"],
  [false, "/s/space-1/prejoin"],
] as const)
  test(`accepting an invite with needsOnboarding ${needsOnboarding} opens ${destination}`, async () => {
    server = { ...newUser, needsOnboarding };
    const { default: InvitePage } = await import("#src/app/invite/[code]/page.tsx");
    await renderPage(
      <PathParamsContext value={{ code: "CODE" }}>
        <InvitePage />
      </PathParamsContext>,
    );
    await settle();
    await press("Vào xóm");
    expect(visited).toEqual([destination]);
  });

test("the start cards lead to creating and exploring", async () => {
  const { StartCards } = await import("#src/app/home/_components/start-cards.tsx");
  await render(<StartCards />);
  const links = Array.from(container.querySelectorAll("a"));
  expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Tạo xóm đầu tiên", "/spaces/new"],
    ["Khám phá xóm", "/spaces"],
  ]);
});

test("the reminder shows after 10 minutes in the xóm and can be closed", async () => {
  const { CharacterReminder, CHARACTER_REMINDER_MS } = await import(
    "#src/app/s/[spaceId]/_components/hud/character-reminder.tsx"
  );
  expect(CHARACTER_REMINDER_MS).toBe(600_000);
  const timers: { run: () => void; ms: number }[] = [];
  const realSetTimeout = globalThis.setTimeout;
  setGlobal("setTimeout", ((run: () => void, ms = 0) => {
    if (ms !== CHARACTER_REMINDER_MS) return realSetTimeout(run, ms);
    timers.push({ run, ms });
    return 0;
  }) as typeof setTimeout);

  await render(<CharacterReminder spaceId="space-1" inSpace />);
  expect(container.textContent).toBe("");
  expect(timers).toHaveLength(1);
  await act(async () => timers[0]?.run());
  expect(container.textContent).toContain("Tạo nhân vật");
  await press("Tạo nhân vật");
  expect(visited).toEqual(["/onboarding?next=%2Fs%2Fspace-1"]);

  const close = container.querySelector('button[aria-label="Đóng"]') as HTMLButtonElement;
  await act(async () => close.click());
  expect(container.textContent).toBe("");
});
