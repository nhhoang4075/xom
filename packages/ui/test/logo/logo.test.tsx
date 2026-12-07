import { describe, expect, test } from "bun:test";
import { X } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { Icon, Logo } from "#src/index.ts";

describe("Logo", () => {
  test("has the wordmark by default and names the mark when alone", () => {
    expect(renderToStaticMarkup(<Logo />)).toContain(">Xóm</span>");
    expect(renderToStaticMarkup(<Logo wordmark={false} />)).toContain('aria-label="Xóm"');
  });
});

describe("Icon", () => {
  test("draws with stroke 1.75 in the current colour and is hidden without a label", () => {
    const html = renderToStaticMarkup(<Icon icon={X} size={16} />);
    expect(html).toContain('stroke-width="1.75"');
    expect(html).toContain('stroke="currentColor"');
    expect(html).toContain('width="16"');
    expect(html).toContain('aria-hidden="true"');
  });
});
