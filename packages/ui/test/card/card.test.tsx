import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Card, CardTray } from "#src/card/index.ts";

describe("Card", () => {
  test("renders a div with the large padding by default", () => {
    const html = renderToStaticMarkup(<Card>Nội dung</Card>);
    expect(html.startsWith("<div")).toBe(true);
    expect(html).toContain('data-padding="lg"');
    expect(html).toContain("Nội dung");
  });

  test("renders the requested element and padding", () => {
    const html = renderToStaticMarkup(
      <Card as="section" padding="none" aria-label="Tóm tắt">
        x
      </Card>,
    );
    expect(html.startsWith("<section")).toBe(true);
    expect(html).toContain('data-padding="none"');
    expect(html).toContain('aria-label="Tóm tắt"');
  });
});

describe("CardTray", () => {
  test("wraps cards in the tray class", () => {
    const html = renderToStaticMarkup(
      <CardTray>
        <Card>a</Card>
      </CardTray>,
    );
    expect(html).toContain('class="xom-card-tray"');
    expect(html).toContain('class="xom-card"');
  });
});
