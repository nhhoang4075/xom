import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { useCollisionDebug } from "#src/hooks/use-collision-debug.ts";

function Probe() {
  const debug = useCollisionDebug();
  return <p data-available={String(debug.available)} data-enabled={String(debug.enabled)} />;
}

describe("useCollisionDebug", () => {
  test("outside a production build the toggle is offered and the overlay starts hidden", () => {
    const html = renderToStaticMarkup(<Probe />);
    expect(html).toContain('data-available="true"');
    expect(html).toContain('data-enabled="false"');
  });
});
