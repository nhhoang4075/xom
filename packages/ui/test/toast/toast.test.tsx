import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Toast } from "#src/toast/index.ts";

describe("Toast", () => {
  test("an error is announced as an alert", () => {
    const html = renderToStaticMarkup(<Toast kind="error" message="Chưa lưu được." />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-kind="error"');
  });

  test("info and success are announced as status messages", () => {
    expect(renderToStaticMarkup(<Toast message="Đã lưu" />)).toContain('role="status"');
    expect(renderToStaticMarkup(<Toast kind="success" message="Đã lưu" />)).toContain('role="status"');
  });

  test("shows the dismiss button only when a handler is given, named Đóng by default", () => {
    expect(renderToStaticMarkup(<Toast message="Đã lưu" />)).not.toContain("xom-toast-dismiss");
    const html = renderToStaticMarkup(<Toast message="Đã lưu" onDismiss={() => {}} />);
    expect(html).toContain("xom-toast-dismiss");
    expect(html).toContain('aria-label="Đóng"');
  });

  test("the dismiss label can be replaced", () => {
    const html = renderToStaticMarkup(<Toast message="Đã lưu" onDismiss={() => {}} dismissLabel="Ẩn" />);
    expect(html).toContain('aria-label="Ẩn"');
  });

  test("shows the action button when an action is given", () => {
    const html = renderToStaticMarkup(
      <Toast kind="error" message="Chưa lưu được." action={{ label: "Thử lại", onClick: () => {} }} />,
    );
    expect(html).toContain("xom-toast-action");
    expect(html).toContain("Thử lại");
  });
});
