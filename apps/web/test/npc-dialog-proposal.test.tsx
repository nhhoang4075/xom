import { expect, test } from "bun:test";
import { NPC_PROFILES, type NpcReply, type NpcRequest } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useState } from "react";
import { NpcDialog } from "#src/app/s/[spaceId]/_components/npc-dialog.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { ToastProvider } from "#src/providers/toast.tsx";

const profile = NPC_PROFILES[1];
const userId = "01a250b9-29a1-7614-b563-86c6d84afca2";
const spaceId = "01a250b9-29a1-7614-b563-86c6d84afca3";
const answerId = "01a250b9-29a1-7614-b563-86c6d84afca4";
const questionId = "01a250b9-29a1-7614-b563-86c6d84afca5";
const answer = "Bạn kiểm tra lại thông tin rồi xác nhận nhé.";
const proposal: NonNullable<NpcReply["proposal"]> = {
  action: "create",
  event: {
    title: "CNW",
    description: "",
    kind: "meeting",
    visibility: "members",
    zoneId: null,
    reserveZone: false,
    startsAt: "2026-12-27T13:00:00.000Z",
    endsAt: "2026-12-27T14:00:00.000Z",
  },
};
const history: NonNullable<NpcReply["history"]> = [
  { id: questionId, role: "user", content: "CNW 20h" },
  { id: answerId, role: "assistant", content: answer },
];

const model = {
  self: {},
  npcs: new Map([[profile.key, { userId, status: "idle" }]]),
  zones: new Map(),
  autoWalk: { cancel: () => {} },
  byUser: () => ({}),
  positionOf: () => ({ x: 0, y: 0 }),
  elevationOf: () => 0,
  nearbyInteractables: () => [],
  isZoneAreaOpen: () => true,
  estimatedServerNow: () => Date.parse("2026-12-27T09:00:00.000Z"),
};

function channel() {
  let saved: NonNullable<NpcReply["history"]> = [];
  return {
    async request(_key: string, input: NpcRequest): Promise<NpcReply> {
      if (input.action === "chat") {
        saved = history;
        return { userId, status: "talking", text: answer, proposal, history };
      }
      return { userId, status: "talking", history: saved };
    },
    cancel: () => {},
  };
}

function Harness({
  npcChannel,
  status = "idle",
}: {
  npcChannel: ReturnType<typeof channel>;
  status?: "idle" | "talking" | "playing";
}) {
  const [open, setOpen] = useState(false);
  return (
    <ToastProvider>
      <NpcDialog
        model={model as never}
        profile={profile}
        state={{ type: "npc:state", userId, npcKey: profile.key, status }}
        open={open}
        onOpenChange={setOpen}
        channel={npcChannel as never}
        heldKeys={{ releaseAll: () => {} } as never}
        viewRef={{
          current: { viewRect: () => ({ x: 0, y: 0, width: 100 }), canvas: { clientWidth: 100 } } as never,
        }}
        canvasRef={{ current: null }}
        focusMap={() => {}}
        spaceId={spaceId}
        timeZone="Asia/Ho_Chi_Minh"
        onMeetupApplied={() => {}}
      />
    </ToastProvider>
  );
}

async function withDialog(
  run: (ui: ReturnType<typeof controls>) => Promise<void>,
  status: "idle" | "talking" | "playing" = "idle",
) {
  const browser = new Window({ url: "http://localhost" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    localStorage: browser.localStorage,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    HTMLFormElement: browser.HTMLFormElement,
    HTMLInputElement: browser.HTMLInputElement,
    HTMLTextAreaElement: browser.HTMLTextAreaElement,
    HTMLSelectElement: browser.HTMLSelectElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    DocumentFragment: browser.DocumentFragment,
    SVGElement: browser.SVGElement,
    Event: browser.Event,
    CustomEvent: browser.CustomEvent,
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
    NodeFilter: browser.NodeFilter,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    fetch: () => new Promise(() => {}),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  try {
    await act(async () => root.render(<Harness npcChannel={channel()} status={status} />));
    await run(controls(browser, host as unknown as HTMLElement));
  } finally {
    await act(async () => root.unmount());
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

function controls(browser: Window, host: HTMLElement) {
  const button = (name: string) =>
    Array.from(host.querySelectorAll("button")).find(
      (item) => item.textContent?.trim().endsWith(name) || item.getAttribute("aria-label") === name,
    );
  const press = async (name: string) => {
    const target = button(name);
    if (!target) throw new Error(`Missing button ${name}`);
    await act(async () => target.click());
  };
  return {
    text: () => host.textContent ?? "",
    button,
    press,
    open: () => press(`Trò chuyện với ${profile.displayName}`),
    close: () => press("Đóng"),
    async say(text: string) {
      const field = host.querySelector("textarea");
      if (!field) throw new Error("Missing composer");
      const setValue = Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set;
      await act(async () => {
        setValue?.call(field, text);
        field.dispatchEvent(new browser.Event("input", { bubbles: true }) as never);
      });
      await press("Gửi");
    },
  };
}

test("a proposal card is still there after the dialog is closed and reopened", async () => {
  await withDialog(async (ui) => {
    await ui.open();
    await ui.say("CNW 20h");
    expect(ui.button("Tạo sự kiện")).toBeDefined();

    await ui.close();
    await ui.open();

    expect(ui.text()).toContain(answer);
    expect(ui.button("Tạo sự kiện")).toBeDefined();
  });
});

test("a confirmed proposal stays confirmed after reopening and cannot be created twice", async () => {
  const original = api.createMeetup;
  let created = 0;
  api.createMeetup = async () => {
    created++;
    return {} as never;
  };
  try {
    await withDialog(async (ui) => {
      await ui.open();
      await ui.say("CNW 20h");
      await ui.press("Tạo sự kiện");

      await ui.close();
      await ui.open();

      expect(ui.text()).toContain("Đã tạo sự kiện.");
      expect(ui.button("Tạo sự kiện")).toBeUndefined();
      expect(created).toBe(1);
    });
  } finally {
    api.createMeetup = original;
  }
});

test("a member can still open the chat while the resident talks to someone else", async () => {
  await withDialog(async (ui) => {
    expect(ui.button(`Trò chuyện với ${profile.displayName}`)).toBeDefined();
  }, "talking");
});

test("the chat is not offered while the resident is playing", async () => {
  await withDialog(async (ui) => {
    expect(ui.button(`Trò chuyện với ${profile.displayName}`)).toBeUndefined();
  }, "playing");
});
