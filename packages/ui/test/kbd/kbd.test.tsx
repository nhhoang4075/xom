import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Kbd } from "#src/kbd/index.ts";

describe("Kbd", () => {
  test("renders a kbd element with the keycap class", () => {
    const html = renderToStaticMarkup(<Kbd>M</Kbd>);
    expect(html).toContain("<kbd");
    expect(html).toContain("xom-kbd");
    expect(html).toContain(">M<");
  });

  test("keeps a custom class", () => {
    expect(renderToStaticMarkup(<Kbd className="extra">W</Kbd>)).toContain("xom-kbd extra");
  });
});
