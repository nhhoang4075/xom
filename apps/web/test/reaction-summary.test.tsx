import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { Comment, Me, Post } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PostCard } from "#src/app/home/_components/post-card.tsx";
import { CommentThread } from "#src/components/comment-thread.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { type FeedData, reactionSummaryLabel } from "#src/lib/feed.ts";
import { ToastProvider } from "#src/providers/toast.tsx";

const FEED_KEY = ["feed"];
const author = { userId: "a", handle: "an", displayName: "An", photoKey: null };
const me = { userId: "me", handle: "vy", displayName: "Vy", photoKey: null } as Me;

const post = (reactionSummary: Post["reactionSummary"]) =>
  ({
    postId: "p",
    author,
    text: "Chào cả xóm",
    photoKeys: [],
    participants: [],
    commentCount: 0,
    reactions: [{ emoji: "👍", count: 1, mine: false }],
    reactionSummary,
    createdAt: new Date().toISOString(),
  }) as unknown as Post;

const feedOf = (entry: Post): FeedData => ({
  pageParams: [undefined],
  pages: [{ items: [entry], nextCursor: null }],
});

const withProviders = (client: QueryClient, children: ReactNode) => (
  <QueryClientProvider client={client}>
    <ToastProvider>{children}</ToastProvider>
  </QueryClientProvider>
);

test("names up to two people and counts the others", () => {
  expect(reactionSummaryLabel({ displayNames: [], total: 0 })).toBeNull();
  expect(reactionSummaryLabel({ displayNames: ["An"], total: 1 })).toBe("An");
  expect(reactionSummaryLabel({ displayNames: ["An", "Bình"], total: 2 })).toBe("An và Bình");
  expect(reactionSummaryLabel({ displayNames: ["An", "Bình"], total: 5 })).toBe("An, Bình và 3 người khác");
  expect(reactionSummaryLabel({ displayNames: ["An"], total: 3 })).toBe("An và 2 người khác");
  expect(reactionSummaryLabel({ displayNames: [], total: 2 })).toBe("2 người");
});

test("a post shows who reacted", () => {
  const entry = post({ displayNames: ["An", "Bình"], total: 5 });
  const html = renderToStaticMarkup(
    withProviders(new QueryClient(), <PostCard post={entry} me={me} feedKey={FEED_KEY} />),
  );
  expect(html).toContain("An, Bình và 3 người khác");
});

test("a comment shows who reacted", () => {
  const client = new QueryClient();
  const comment = {
    commentId: "c",
    author,
    text: "Hay quá",
    reactionSummary: { displayNames: ["Bình"], total: 1 },
    createdAt: new Date().toISOString(),
  } as unknown as Comment;
  client.setQueryData(["comments", "post", "p"], {
    pageParams: [undefined],
    pages: [{ items: [comment], nextCursor: null }],
  });
  const html = renderToStaticMarkup(
    withProviders(client, <CommentThread targetKind="post" targetId="p" me={me} />),
  );
  expect(html).toContain("Cảm xúc: Bình");
});

test("reacting reloads the names from the server", async () => {
  const browser = new Window({ url: "http://localhost" });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const define = (name: string, value: unknown) => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  for (const name of ["window", "document", "navigator", "Node", "Element", "HTMLElement", "Event"])
    define(name, name === "window" ? browser : Reflect.get(browser, name));
  define("IS_REACT_ACT_ENVIRONMENT", true);
  const { addReaction, getPost } = api;
  const loaded: string[] = [];
  api.addReaction = async () => {};
  api.getPost = async (postId) => {
    loaded.push(postId);
    return post({ displayNames: ["Vy"], total: 1 });
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } } });
  client.setQueryData(FEED_KEY, feedOf(post({ displayNames: [], total: 0 })));
  function Feed() {
    const feed = useQuery<FeedData>({ queryKey: FEED_KEY, queryFn: () => new Promise<FeedData>(() => {}) });
    const entry = feed.data?.pages[0]?.items[0];
    return entry ? <PostCard post={entry} me={me} feedKey={FEED_KEY} /> : null;
  }
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  try {
    await act(async () => root.render(withProviders(client, <Feed />)));
    const button = browser.document.body.querySelector('button[aria-label="👍 1"]');
    await act(async () => {
      button?.dispatchEvent(new browser.MouseEvent("click", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(loaded).toEqual(["p"]);
    expect(browser.document.body.textContent).toContain("Vy");
    expect(browser.document.body.querySelector('button[aria-label="👍 2"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    Object.assign(api, { addReaction, getPost });
    client.clear();
    browser.happyDOM.abort();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
