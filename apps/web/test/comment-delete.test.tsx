import { expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Comment, Me } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import { CommentThread } from "#src/components/comment-thread.tsx";
import { api } from "#src/lib/api/endpoints.ts";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

const me = { userId: "me", handle: "vy", displayName: "Vy", photoKey: null } as Me;
const other = { userId: "a", handle: "an", displayName: "An", photoKey: null };

const comment = (commentId: string, author: Comment["author"], text: string) =>
  ({
    commentId,
    author,
    text,
    reactionSummary: { displayNames: [], total: 0 },
    createdAt: new Date().toISOString(),
  }) as unknown as Comment;

async function withThread(
  deleteComment: (commentId: string) => Promise<void>,
  run: (page: {
    text: () => string;
    buttons: (label: string) => HTMLButtonElement[];
    click: (label: string) => Promise<void>;
    deleted: () => number;
  }) => Promise<void>,
) {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of [
    "window",
    "document",
    "navigator",
    "Node",
    "NodeFilter",
    "Element",
    "HTMLElement",
    "HTMLInputElement",
    "Event",
    "CustomEvent",
    "MutationObserver",
    "ResizeObserver",
  ])
    define(name, name === "window" ? browser : Reflect.get(browser, name));
  for (const name of ["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"] as const)
    define(name, browser[name].bind(browser));
  define("IS_REACT_ACT_ENVIRONMENT", true);
  const original = api.deleteComment;
  api.deleteComment = deleteComment;
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } } });
  client.setQueryData(["comments", "post", "p"], {
    pageParams: [undefined],
    pages: [
      { items: [comment("mine", me, "Của tôi"), comment("theirs", other, "Của An")], nextCursor: null },
    ],
  });
  let deleted = 0;
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const buttons = (label: string) =>
    [...browser.document.body.querySelectorAll('button, [role="menuitem"]')].filter(
      (button) => (button.getAttribute("aria-label") ?? button.textContent) === label,
    ) as unknown as HTMLButtonElement[];
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <CommentThread targetKind="post" targetId="p" me={me} onDeleted={() => deleted++} />
        </QueryClientProvider>,
      ),
    );
    await run({
      text: () => host.textContent,
      buttons,
      deleted: () => deleted,
      click: async (label) => {
        const button = buttons(label)[0];
        if (!button) throw new Error(`No button ${label}`);
        await act(async () => {
          if (button.getAttribute("aria-haspopup") === "menu")
            button.dispatchEvent(
              new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
            );
          else button.click();
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      },
    });
  } finally {
    await act(async () => root.unmount());
    api.deleteComment = original;
    client.clear();
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

test("only my own comment can be deleted, after a confirmation", async () => {
  const calls: string[] = [];
  await withThread(
    async (commentId) => void calls.push(commentId),
    async (page) => {
      expect(page.buttons("Thao tác với bình luận")).toHaveLength(1);
      await page.click("Thao tác với bình luận");
      await page.click("Xoá");
      expect(calls).toEqual([]);
      await page.click("Xoá");
      expect(calls).toEqual(["mine"]);
      expect(page.text()).not.toContain("Của tôi");
      expect(page.text()).toContain("Của An");
      expect(page.deleted()).toBe(1);
    },
  );
});

test("a failed delete keeps the comment and says so", async () => {
  await withThread(
    async () => {
      throw new Error("offline");
    },
    async (page) => {
      await page.click("Thao tác với bình luận");
      await page.click("Xoá");
      await page.click("Xoá");
      expect(page.text()).toContain("Của tôi");
      expect(page.text()).toContain("Không xoá được bình luận");
      expect(page.deleted()).toBe(0);
    },
  );
});
