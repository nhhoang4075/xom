import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Button, ButtonLink } from "#src/button/index.ts";

describe("Button", () => {
  test("defaults to a secondary medium button that never submits a form", () => {
    const html = renderToStaticMarkup(<Button>Lưu</Button>);
    expect(html).toContain('type="button"');
    expect(html).toContain('data-variant="secondary"');
    expect(html).toContain('data-size="md"');
    expect(html).toContain('data-shape="rounded"');
  });

  test("passes variant, size, shape and type through to data attributes", () => {
    const html = renderToStaticMarkup(
      <Button variant="accent" size="lg" shape="pill" type="submit">
        Mời
      </Button>,
    );
    expect(html).toContain('data-variant="accent"');
    expect(html).toContain('data-size="lg"');
    expect(html).toContain('data-shape="pill"');
    expect(html).toContain('type="submit"');
  });

  test("merges a custom class name after the base class", () => {
    const html = renderToStaticMarkup(<Button className="extra">Đóng</Button>);
    expect(html).toContain('class="xom-btn extra"');
  });

  test("loading keeps the label in layout, disables the button and announces the loading label", () => {
    const html = renderToStaticMarkup(<Button loading>Lưu</Button>);
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-loading="true"');
    expect(html).toContain("Lưu");
    expect(html).toContain("Đang…");
    expect(html).toContain('class="xom-spinner" aria-hidden="true"');
  });

  test("loading label can be replaced", () => {
    const html = renderToStaticMarkup(
      <Button loading loadingLabel="Đang lưu…">
        Lưu
      </Button>,
    );
    expect(html).toContain("Đang lưu…");
  });

  test("idle button has no busy state and no spinner", () => {
    const html = renderToStaticMarkup(<Button>Lưu</Button>);
    expect(html).not.toContain("aria-busy");
    expect(html).not.toContain("xom-spinner");
  });

  test("disabled button is disabled", () => {
    expect(renderToStaticMarkup(<Button disabled>Lưu</Button>)).toContain("disabled");
  });

  test("icon button keeps its accessible name", () => {
    const html = renderToStaticMarkup(
      <Button variant="icon" aria-label="Đóng">
        <svg aria-hidden="true" />
      </Button>,
    );
    expect(html).toContain('data-variant="icon"');
    expect(html).toContain('aria-label="Đóng"');
  });

  test("ButtonLink renders a styled anchor with the shared button variants", () => {
    const html = renderToStaticMarkup(
      <ButtonLink href="/s/space?dm=user" variant="accent" size="lg" shape="pill">
        Nhắn tin
      </ButtonLink>,
    );
    expect(html).toContain('<a href="/s/space?dm=user"');
    expect(html).toContain('class="xom-btn"');
    expect(html).toContain('data-variant="accent"');
    expect(html).toContain('data-size="lg"');
    expect(html).toContain('data-shape="pill"');
    expect(html).toContain("Nhắn tin");
  });
});
