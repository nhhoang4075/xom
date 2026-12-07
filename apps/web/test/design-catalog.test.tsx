import { afterEach, describe, expect, test } from "bun:test";
import tokens from "@xom/ui/tokens.json";
import { renderToStaticMarkup } from "react-dom/server";
import DesignPage from "#src/app/design/page.tsx";
import { tokenVariable } from "#src/lib/design/token-variables.ts";

const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  Reflect.set(process.env, "NODE_ENV", originalNodeEnv);
});

describe("design catalog page", () => {
  test("lists every semantic colour, palette hue and text step from tokens.json", () => {
    const html = renderToStaticMarkup(<DesignPage />);
    for (const name of Object.keys(tokens.color.light)) {
      expect(html).toContain(tokenVariable("color", name));
    }
    for (const hue of Object.keys(tokens.palette)) {
      expect(html).toContain(`>${hue}</h3>`);
    }
    for (const name of Object.keys(tokens.text)) {
      expect(html).toContain(tokenVariable("text", name));
    }
  });

  test("shows the light and the dark value of a colour", () => {
    const html = renderToStaticMarkup(<DesignPage />);
    expect(html).toContain(tokens.color.light.primary);
    expect(html).toContain(tokens.color.dark.primary);
  });

  test("shows every ui component", () => {
    const html = renderToStaticMarkup(<DesignPage />);
    for (const marker of [
      "xom-btn",
      "xom-badge",
      "xom-card",
      "xom-card-tray",
      "xom-field",
      "xom-toast",
      "xom-select",
      "xom-checkbox",
      "xom-radio-group",
      "xom-switch",
      "xom-segmented",
      "xom-tabs",
      "xom-photo",
      "xom-list",
      "xom-empty",
      "xom-skeleton",
      "xom-logo",
      "xom-icon",
    ]) {
      expect(html).toMatch(new RegExp(`class="(?:[^"]* )?${marker}[ "]`));
    }
  });

  test("is not available in production", () => {
    Reflect.set(process.env, "NODE_ENV", "production");
    expect(() => DesignPage()).toThrow();
  });
});
