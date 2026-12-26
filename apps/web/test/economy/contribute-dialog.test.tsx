import { expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { ToastProvider } from "#src/providers/toast.tsx";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

test("a failed contribution dialog retries the submitted amount and key when wallet becomes empty", async () => {
  const browser = new Window({ url: "http://localhost" });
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
    ResizeObserver: browser.ResizeObserver,
    CustomEvent: browser.CustomEvent,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const [{ createRoot }, { ContributeDialog }] = await Promise.all([
    import("react-dom/client"),
    import("#src/app/s/[spaceId]/_components/economy/contribute-dialog.tsx"),
  ]);
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  const queryClient = new QueryClient();
  const saved = api.contributeToFund;
  const calls: { amount: number; key: string }[] = [];
  api.contributeToFund = async (_spaceId, body, key) => {
    calls.push({ amount: body.amount, key });
    throw new Error("response lost");
  };
  const view = (balance: number) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ContributeDialog spaceId="test-space" balance={balance} open onOpenChange={() => undefined} />
      </ToastProvider>
    </QueryClientProvider>
  );
  const submit = async () => {
    const form = browser.document.querySelector("form");
    if (!form) throw new Error("Contribution form missing");
    await act(async () => {
      form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
  };
  try {
    await act(async () => root.render(view(15)));
    await submit();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.amount).toBe(10);
    await act(async () => root.render(view(0)));
    const retry = [...browser.document.querySelectorAll("button")].find((button) =>
      button.textContent.includes("Thử lại"),
    );
    expect(retry?.disabled).toBe(false);
    await submit();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    api.contributeToFund = async () => {
      throw new ApiError(422, "insufficient_funds", "Ví không đủ Xu.");
    };
    await act(async () => root.render(view(15)));
    await submit();
    const released = [...browser.document.querySelectorAll("button")].some((button) =>
      button.textContent.includes("Góp Xu"),
    );
    expect(released).toBe(true);
  } finally {
    api.contributeToFund = saved;
    await act(async () => root.unmount());
    queryClient.clear();
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
