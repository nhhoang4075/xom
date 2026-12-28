import { expect, mock, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CreatePostRequest, Me, Meetup, Post, RecapDraft, UserSummary } from "@xom/protocol";
import { type HTMLTextAreaElement, Window } from "happy-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { act, type ReactNode, useLayoutEffect } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import * as boardPicture from "#src/lib/collab/board-picture.ts";
import * as photo from "#src/lib/photo.ts";
import { ToastProvider } from "#src/providers/toast.tsx";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence", "@radix-ui/react-popper"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}
const { RecapDialog } = await import("#src/app/home/_components/recap-dialog.tsx");
const { PostCompanions } = await import("#src/app/home/_components/post-companions.tsx");
const { MeetupRecap } = await import("#src/app/s/[spaceId]/_components/calendar/meetup-recap.tsx");

const DOM_NAMES = [
  "window",
  "document",
  "navigator",
  "Node",
  "NodeFilter",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "HTMLSelectElement",
  "HTMLTextAreaElement",
  "DocumentFragment",
  "Event",
  "CustomEvent",
  "MutationObserver",
  "ResizeObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

const person = (userId: string, displayName: string): UserSummary => ({
  userId,
  handle: userId,
  displayName,
  photoKey: null,
});
const me = person("me", "Hà") as unknown as Me;
const source = { kind: "meetup" as const, id: "0198f0a0-0000-7000-8000-000020261212" };
const draft: RecapDraft = {
  source,
  spaceId: "s",
  title: "Workshop Git",
  startedAt: "2026-12-12T01:00:00.000Z",
  endedAt: "2026-12-12T02:50:00.000Z",
  participants: [person("me", "Hà"), person("minh", "Minh"), person("vy", "Vy")],
  zoneName: "Sân khấu",
  noteId: source.id,
  boardPageIds: [],
  files: [{ fileId: "f", name: "slide.pdf", contentType: "application/pdf" }],
  suggestedText: "Workshop Git\n1 giờ 50 phút · 3 người · Sân khấu",
  photoKeys: [],
  postedPostId: null,
};
const posted: Post = {
  postId: "p",
  kind: "recap",
  author: person("minh", "Minh"),
  spaceId: "s",
  audience: "members",
  text: "Buổi học vui",
  photoKeys: [],
  recapSource: source,
  participants: [person("me", "Hà"), person("vy", "Vy")],
  commentCount: 0,
  reactions: [],
  reactionSummary: { displayNames: [], total: 0 },
  createdAt: "2026-12-12T03:00:00.000Z",
  updatedAt: "2026-12-12T03:00:00.000Z",
};

interface Page {
  text: () => string;
  editor: () => HTMLTextAreaElement | null;
  write: (text: string) => Promise<void>;
  press: (label: string) => Promise<void>;
  images: () => number;
}

async function withPage(
  children: ReactNode,
  server: Partial<Pick<typeof api, "recapDraft" | "createPost" | "getPost">>,
  run: (page: Page) => Promise<void>,
) {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const name of [...DOM_NAMES, "IS_REACT_ACT_ENVIRONMENT"] as const) {
    const value =
      name === "IS_REACT_ACT_ENVIRONMENT" ? true : name === "window" ? browser : Reflect.get(browser, name);
    const isMethod = typeof value === "function" && /^[a-z]/.test(name);
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(browser) : value,
    });
  }
  const { recapDraft, createPost, getPost } = api;
  Object.assign(api, server);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const { body } = browser.document;
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
  const editor = () => body.querySelector("textarea");
  const router = { push() {}, replace() {}, prefetch() {} } as never;
  try {
    await act(async () =>
      root.render(
        <AppRouterContext value={router}>
          <QueryClientProvider client={client}>
            <ToastProvider>{children}</ToastProvider>
          </QueryClientProvider>
        </AppRouterContext>,
      ),
    );
    await settle();
    await run({
      text: () => body.textContent ?? "",
      editor,
      images: () => body.querySelectorAll('img[alt^="Ảnh đã chọn"]').length,
      async write(text) {
        const area = editor();
        await act(async () => {
          Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")?.set?.call(
            area,
            text,
          );
          area?.dispatchEvent(new browser.Event("input", { bubbles: true }));
        });
      },
      async press(label) {
        const button = [...body.querySelectorAll("button")].find((entry) =>
          entry.textContent.includes(label),
        );
        if (!button) throw new Error(`No button ${label}`);
        await act(async () => button.click());
        await settle();
      },
    });
  } finally {
    await act(async () => root.unmount());
    Object.assign(api, { recapDraft, createPost, getPost });
    client.clear();
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

const dialog = (onClose = () => {}) => <RecapDialog source={source} me={me} onClose={onClose} />;

test("the draft is shown, edited and posted only when the user asks", async () => {
  const sent: CreatePostRequest[] = [];
  let closed = 0;
  const server = {
    recapDraft: async () => draft,
    createPost: async (body: CreatePostRequest) => {
      sent.push(body);
      return posted;
    },
  };
  await withPage(
    dialog(() => closed++),
    server,
    async (page) => {
      for (const part of ["Tóm tắt sự kiện", "cùng với Minh và Vy", "Mở biên bản", "slide.pdf"])
        expect(page.text()).toContain(part);
      expect(page.text()).toContain("Workshop Git · 1 giờ 50 phút · Sân khấu");
      expect(page.editor()?.value).toBe(draft.suggestedText);
      expect(sent).toEqual([]);
      await page.write("  Buổi học vui  ");
      await page.press("Đăng lên bảng tin");
      expect(sent).toEqual([{ text: "Buổi học vui", photoKeys: [], spaceId: "s", recapSource: source }]);
      expect(closed).toBe(1);
    },
  );
});

test("the picture of an untouched board is added to the draft", async () => {
  const draw = spyOn(boardPicture, "drawBoardPicture").mockImplementation(async (_spaceId, pageId) =>
    pageId === "empty" ? null : new Blob(["board"]),
  );
  const compress = spyOn(photo, "compressPostPhoto").mockImplementation(async (blob) => ({
    blob,
    contentType: "image/webp",
    previewUrl: "blob:board",
  }));
  try {
    const server = { recapDraft: async () => ({ ...draft, boardPageIds: ["empty", "drawn"] }) };
    await withPage(dialog(), server, async (page) => {
      expect(draw.mock.calls).toEqual([
        ["s", "empty"],
        ["s", "drawn"],
      ]);
      expect(page.images()).toBe(1);
      expect(page.text()).not.toContain("Đang lấy ảnh bảng trắng…");
    });
  } finally {
    draw.mockRestore();
    compress.mockRestore();
  }
});

test("a session that already has a recap shows that post", async () => {
  const server = {
    recapDraft: async () => ({ ...draft, postedPostId: "p" }),
    getPost: async () => posted,
  };
  await withPage(dialog(), server, async (page) => {
    expect(page.text()).toContain("Buổi này đã có bài tóm tắt.");
    expect(page.text()).toContain("Buổi học vui");
    expect(page.text()).toContain("Minh cùng với Hà và Vy");
    expect(page.editor()).toBeNull();
  });
});

test("losing the race to post shows the recap of the other person", async () => {
  let taken = false;
  const server = {
    recapDraft: async () => ({ ...draft, postedPostId: taken ? "p" : null }),
    createPost: async () => {
      taken = true;
      throw new ApiError(409, "conflict", "Buổi này đã có bài tóm tắt.", { postId: "p" });
    },
    getPost: async () => posted,
  };
  await withPage(dialog(), server, async (page) => {
    await page.press("Đăng lên bảng tin");
    expect(page.editor()).toBeNull();
    expect(page.text()).toContain("Buổi học vui");
  });
});

test("someone who was not present is told so", async () => {
  const server = {
    recapDraft: async () => {
      throw new ApiError(404, "not_found", "Không tìm thấy buổi này.");
    },
  };
  await withPage(dialog(), server, async (page) => {
    expect(page.text()).toContain("Chỉ người có mặt trong buổi này mới mở được bản tóm tắt.");
    expect(page.editor()).toBeNull();
  });
});

test("a post names three people and unfolds the others", async () => {
  const people = ["An", "Bình", "Chi", "Dũng", "Em"].map((name) => person(name, name));
  await withPage(<PostCompanions people={people} />, {}, async (page) => {
    expect(page.text().trim()).toBe("cùng với An, Bình, Chi và 2 người khác");
    await page.press("2 người khác");
    expect(page.text().trim()).toBe("cùng với An, Bình, Chi, Dũng và Em");
  });
});

const meetup = {
  meetupId: "0198f0a0-0000-7000-8000-0000abcdef01",
  occurrence: "2026-12-12",
  reserveZone: true,
  startsAt: draft.startedAt,
  endsAt: draft.endedAt,
  cancelledAt: null,
} as Meetup;

test("a finished event offers its recap to the people who attended", async () => {
  const asked: unknown[] = [];
  const recapDraft = async (wanted: typeof source) => {
    asked.push(wanted);
    return draft;
  };
  await withPage(
    <MeetupRecap meetup={meetup} me={me} />,
    { recapDraft: recapDraft as typeof api.recapDraft },
    async (page) => {
      expect(asked).toEqual([source]);
      await page.press("Viết bản tóm tắt");
      expect(page.editor()?.value).toBe(draft.suggestedText);
    },
  );
});

test("an event that has not ended, or that the viewer missed, offers no recap", async () => {
  const later = new Date(Date.now() + 60_000).toISOString();
  await withPage(
    <MeetupRecap meetup={{ ...meetup, startsAt: new Date().toISOString(), endsAt: later }} me={me} />,
    { recapDraft: async () => draft },
    async (page) => expect(page.text()).toBe(""),
  );
  const missed = async () => {
    throw new ApiError(404, "not_found", "Không tìm thấy buổi này.");
  };
  await withPage(<MeetupRecap meetup={meetup} me={me} />, { recapDraft: missed }, async (page) =>
    expect(page.text()).toBe(""),
  );
});
