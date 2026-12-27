import { expect, test } from "bun:test";
import type { FileDto } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import { previewKind } from "#src/lib/files/preview-kind.ts";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

test("each cabinet file type has its way of previewing", () => {
  expect(previewKind("image/png")).toBe("image");
  expect(previewKind("application/pdf")).toBe("pdf");
  expect(previewKind(DOCX)).toBe("text");
  expect(previewKind("application/zip")).toBe("text");
  expect(previewKind("application/octet-stream")).toBeNull();
});

const file = (contentType: string, name: string) =>
  ({
    fileId: "01a250b9-29a1-7614-b563-86c6d84afca2",
    name,
    contentType,
    sizeBytes: 10,
    source: "upload",
    uploader: { userId: "u", handle: "an", displayName: "An" },
    createdAt: "2026-12-27T09:00:00.000Z",
  }) as unknown as FileDto;

async function pressRow(
  row: FileDto,
  preview: boolean,
  check: (body: () => string, page: Window["document"]) => void,
) {
  const browser = new Window({ url: "http://localhost" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    HTMLInputElement: browser.HTMLInputElement,
    DocumentFragment: browser.DocumentFragment,
    Event: browser.Event,
    CustomEvent: browser.CustomEvent,
    FocusEvent: browser.FocusEvent,
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    NodeFilter: browser.NodeFilter,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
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
  const { CabinetFileRow } = await import("#src/app/s/[spaceId]/_components/cabinet/cabinet-file-row.tsx");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  try {
    await act(async () => root.render(<CabinetFileRow file={row} preview={preview} />));
    const target = Array.from(host.querySelectorAll("button")).find((button) =>
      button.textContent?.includes(row.name),
    );
    await act(async () => target?.click());
    check(() => browser.document.body.textContent ?? "", browser.document);
  } finally {
    await act(async () => root.unmount());
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test("pressing a document shows its text", async () => {
  const original = api.filePreview;
  api.filePreview = async () => ({ text: "Đề cương tuần 1", truncated: true });
  try {
    await pressRow(file(DOCX, "de-cuong.docx"), true, (body) => {
      expect(body()).toContain("Đề cương tuần 1");
      expect(body()).toContain("Chỉ hiện phần đầu của tài liệu.");
    });
  } finally {
    api.filePreview = original;
  }
});

test("a PDF opens in a full size preview with its new tab action in the header", async () => {
  const original = api.fileDownloadUrl;
  api.fileDownloadUrl = async () => ({ url: "about:blank" }) as Awaited<ReturnType<typeof original>>;
  try {
    await pressRow(file("application/pdf", "bai-bao.pdf"), true, (_body, page) => {
      expect(page.querySelector(".xom-dialog")?.getAttribute("data-size")).toBe("full");
      const link = page.querySelector(".xom-dialog-header a");
      expect(link?.textContent).toBe("");
      expect(link?.getAttribute("aria-label")).toBe("Mở trong tab mới");
      expect(link?.getAttribute("data-variant")).toBe("icon");
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(page.querySelector(".xom-dialog-body iframe")).not.toBeNull();
    });
  } finally {
    api.fileDownloadUrl = original;
  }
});

test("a file in the trash is not previewed", async () => {
  const original = api.filePreview;
  let asked = 0;
  api.filePreview = async () => {
    asked++;
    return { text: "x", truncated: false };
  };
  try {
    await pressRow(file(DOCX, "de-cuong.docx"), false, () => expect(asked).toBe(0));
  } finally {
    api.filePreview = original;
  }
});
