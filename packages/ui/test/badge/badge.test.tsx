import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Badge, formatBadgeCount } from "#src/badge/index.ts";

describe("formatBadgeCount", () => {
  test("shows the number up to 99", () => {
    expect(formatBadgeCount(0)).toBe("0");
    expect(formatBadgeCount(7)).toBe("7");
    expect(formatBadgeCount(99)).toBe("99");
  });

  test("shows 99+ above 99", () => {
    expect(formatBadgeCount(100)).toBe("99+");
    expect(formatBadgeCount(1240)).toBe("99+");
  });

  test("honours a custom maximum", () => {
    expect(formatBadgeCount(9, 9)).toBe("9");
    expect(formatBadgeCount(10, 9)).toBe("9+");
  });

  test("never shows a negative or fractional count", () => {
    expect(formatBadgeCount(-3)).toBe("0");
    expect(formatBadgeCount(4.8)).toBe("4");
  });
});

describe("Badge", () => {
  test("label variant is the default and renders its children", () => {
    const html = renderToStaticMarkup(<Badge tone="success">Đang diễn ra</Badge>);
    expect(html).toContain('data-variant="label"');
    expect(html).toContain('data-tone="success"');
    expect(html).toContain("Đang diễn ra");
  });

  test("count variant caps the number", () => {
    const html = renderToStaticMarkup(<Badge variant="count" count={120} tone="accent" />);
    expect(html).toContain('data-variant="count"');
    expect(html).toContain(">99+<");
  });

  test("dot variant is an image with an accessible name and no text", () => {
    const html = renderToStaticMarkup(<Badge variant="dot" label="Có tin mới" tone="danger" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Có tin mới"');
    expect(html).toContain('data-variant="dot"');
    expect(html).toContain("></span>");
  });

  test("tone defaults to neutral", () => {
    expect(renderToStaticMarkup(<Badge>Mới</Badge>)).toContain('data-tone="neutral"');
  });
});
