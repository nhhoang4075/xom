import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Field } from "#src/field/index.ts";

describe("Field", () => {
  test("links the label to the control", () => {
    const html = renderToStaticMarkup(<Field id="email" label="Email" />);
    expect(html).toContain('for="email"');
    expect(html).toContain('id="email"');
  });

  test("a valid field has no invalid state and no description", () => {
    const html = renderToStaticMarkup(<Field id="email" label="Email" />);
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("data-invalid");
  });

  test("an error marks the control invalid and describes it by the error line", () => {
    const html = renderToStaticMarkup(
      <Field id="email" label="Email" error="Email này chưa đúng định dạng." />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="email-error"');
    expect(html).toContain('id="email-error"');
    expect(html).toContain("Email này chưa đúng định dạng.");
    expect(html).toContain("data-invalid");
  });

  test("hint and error are both referenced, after any existing description", () => {
    const html = renderToStaticMarkup(
      <Field id="name" label="Tên" hint="2 đến 40 ký tự" error="Tên quá ngắn" aria-describedby="extra" />,
    );
    expect(html).toContain('aria-describedby="extra name-hint name-error"');
  });

  test("a hidden label stays in the DOM for assistive technology", () => {
    const html = renderToStaticMarkup(<Field id="q" label="Tìm kiếm" hideLabel type="search" />);
    expect(html).toContain('class="xom-field-label xom-visually-hidden"');
    expect(html).toContain("Tìm kiếm");
    expect(html).toContain('type="search"');
  });

  test("generates an id when none is given", () => {
    const html = renderToStaticMarkup(<Field label="Tên" />);
    const id = /<input[^>]* id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
  });
});
