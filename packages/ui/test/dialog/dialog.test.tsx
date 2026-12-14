import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, type ReactNode, useState } from "react";
import type { Root } from "react-dom/client";
import { installDom } from "#test/dom.ts";

let restore: () => void;
let root: Root;

beforeEach(() => {
  restore = installDom();
});

afterEach(async () => {
  await act(async () => root.unmount());
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  restore();
});

async function render(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(node));
}

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent === name,
  ) as HTMLButtonElement;

describe("dialogs", () => {
  test("focus goes to the first element, Esc closes and focus returns to a plain opener", async () => {
    const { Dialog } = await import("#src/dialog/index.ts");
    function Example() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Mở
          </button>
          <Dialog title="Đổi tên" open={open} onOpenChange={setOpen}>
            <input aria-label="Tên xóm" />
          </Dialog>
        </>
      );
    }
    await render(<Example />);
    const opener = button("Mở");
    opener.focus();
    await act(async () => opener.click());
    await tick();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Tên xóm");

    await act(async () => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await tick();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  test("while the content is loading the dialog takes the focus, not the close button", async () => {
    const { Dialog } = await import("#src/dialog/index.ts");
    await render(
      <Dialog title="Mời vào xóm" defaultOpen>
        <p>Đang tạo lời mời…</p>
      </Dialog>,
    );
    await tick();
    expect(document.activeElement).toBe(document.querySelector('[role="dialog"]'));
  });

  test("a tooltip icon does not take autofocus or consume the first Escape after keyboard opening", async () => {
    const { Dialog } = await import("#src/dialog/index.ts");
    const { Tooltip } = await import("#src/tooltip/index.ts");
    function Example() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onKeyDown={(event) => {
              if (event.key === "Enter") setOpen(true);
            }}
          >
            Mở
          </button>
          <Dialog title="Tuỳ chọn" open={open} onOpenChange={setOpen}>
            <Tooltip content="Thông tin">
              <button type="button" aria-label="Thông tin">
                i
              </button>
            </Tooltip>
          </Dialog>
        </>
      );
    }

    await render(<Example />);
    const opener = button("Mở");
    opener.focus();
    await act(async () => {
      opener.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await tick();

    const dialog = document.querySelector('[role="dialog"]');
    const tooltipTrigger = document.querySelector<HTMLButtonElement>("[data-xom-tooltip-trigger]");
    expect(document.activeElement).toBe(dialog);
    expect(tooltipTrigger?.tabIndex).toBe(0);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    await act(async () => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await tick();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("initial focus skips hidden, disabled and tabindex -1 controls and can focus a link", async () => {
    const { Dialog } = await import("#src/dialog/index.ts");
    await render(
      <Dialog title="Tài liệu" defaultOpen>
        <div hidden>
          <input aria-label="Ô nhập ẩn" />
        </div>
        <div style={{ display: "none" }}>
          <button type="button">Nút ẩn</button>
        </div>
        <button type="button" disabled>
          Nút bị tắt
        </button>
        <input aria-label="Chỉ tiêu điểm bằng mã" tabIndex={-1} />
        <a href="/documents" aria-label="Mở tài liệu">
          Mở tài liệu
        </a>
      </Dialog>,
    );
    await tick();

    expect(document.activeElement?.getAttribute("aria-label")).toBe("Mở tài liệu");
  });

  test("a confirmation is an alert dialog that starts on the safe button and waits for the caller", async () => {
    const { ConfirmDialog } = await import("#src/dialog/index.ts");
    let confirmed = 0;
    await render(
      <ConfirmDialog
        title="Xoá tài liệu này?"
        description="Không hoàn tác được."
        confirmLabel="Xoá tài liệu"
        cancelLabel="Giữ lại"
        tone="danger"
        defaultOpen
        onConfirm={() => {
          confirmed += 1;
        }}
      />,
    );
    await tick();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(document.activeElement?.textContent).toBe("Giữ lại");
    await act(async () => button("Xoá tài liệu").click());
    expect(confirmed).toBe(1);
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  });
});
