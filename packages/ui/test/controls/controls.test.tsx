import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Checkbox,
  RadioGroup,
  SegmentedControl,
  Select,
  Switch,
  Tabs,
  TextareaField,
  TOOLTIP_DELAY_MS,
} from "#src/index.ts";

describe("form controls", () => {
  test("a checkbox error is linked to the box", () => {
    const html = renderToStaticMarkup(<Checkbox id="rules" label="Đồng ý" error="Cần chọn ô này." />);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="rules-error"');
  });

  test("radios share one name and mark the chosen one", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Nhịp"
        name="rhythm"
        defaultValue="b"
        options={[
          { value: "a", label: "25/5" },
          { value: "b", label: "50/10" },
        ]}
      />,
    );
    expect(html.match(/name="rhythm"/g)).toHaveLength(2);
    expect(html).toMatch(/checked="" value="b"|value="b"[^>]*checked=""/);
  });

  test("a switch is a switch, and loading locks it", () => {
    const html = renderToStaticMarkup(<Switch label="Khoá phòng" checked loading />);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("disabled");
  });

  test("a segmented control is a named group of radios", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Kênh chat"
        value="all"
        options={[
          { value: "room", label: "Phòng", disabled: true },
          { value: "all", label: "Cả xóm" },
        ]}
      />,
    );
    expect(html).toContain('role="radiogroup" aria-label="Kênh chat"');
    expect(html.match(/type="radio"/g)).toHaveLength(2);
  });

  test("a select binds its label, error and the shared setting width", () => {
    const html = renderToStaticMarkup(
      <Select id="cam" label="Camera" error="Chưa chọn." width="setting" options={[]} />,
    );
    expect(html).toContain('for="cam"');
    expect(html).toContain('data-width="setting"');
    expect(html).toContain('aria-describedby="cam-error"');
  });

  test("a textarea uses the same error wiring", () => {
    const html = renderToStaticMarkup(<TextareaField id="bio" label="Giới thiệu" error="Quá dài." />);
    expect(html).toContain("<textarea");
    expect(html).toContain('aria-describedby="bio-error"');
  });

  test("tabs expose a tablist and select the first tab", () => {
    const html = renderToStaticMarkup(
      <Tabs
        label="Hồ sơ"
        items={[
          { value: "posts", label: "Bài đăng", content: "một" },
          { value: "spaces", label: "Xóm", content: "hai" },
        ]}
      />,
    );
    expect(html).toContain('role="tablist"');
    expect(html).toMatch(/aria-selected="true"[^>]*>Bài đăng/);
  });

  test("the tooltip waits 400 ms of hover", () => {
    expect(TOOLTIP_DELAY_MS).toBe(400);
  });
});
