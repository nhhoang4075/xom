import { describe, expect, test } from "bun:test";
import { listFiles, readText, relativeTo, UI_SRC } from "./source-files.ts";

const LITERAL_COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(/i;
const NAMED_COLOR = /:\s*(?:white|black|red|green|blue|gray|grey|yellow|orange|purple|pink)\b/i;

describe("packages/ui/src styles", () => {
  const stylesheets = listFiles(UI_SRC, "**/*.css");

  test("there are stylesheets to check", () => {
    expect(stylesheets.length).toBeGreaterThan(0);
  });

  test("contain no literal hex, rgb or hsl colours", () => {
    const offenders = stylesheets.filter((file) => LITERAL_COLOR.test(readText(file)));
    expect(offenders.map((file) => relativeTo(UI_SRC, file))).toEqual([]);
  });

  test("contain no named colours", () => {
    const offenders = stylesheets.filter((file) => NAMED_COLOR.test(readText(file)));
    expect(offenders.map((file) => relativeTo(UI_SRC, file))).toEqual([]);
  });

  test("never read the raw palette", () => {
    const offenders = stylesheets.filter((file) => readText(file).includes("--xom-palette-"));
    expect(offenders.map((file) => relativeTo(UI_SRC, file))).toEqual([]);
  });

  test("do not switch themes themselves", () => {
    const offenders = stylesheets.filter((file) => /prefers-color-scheme|data-theme/.test(readText(file)));
    expect(offenders.map((file) => relativeTo(UI_SRC, file))).toEqual([]);
  });
});
