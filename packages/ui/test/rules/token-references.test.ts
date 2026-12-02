import { describe, expect, test } from "bun:test";
import { listFiles, readText, relativeTo, TOKENS_CSS, UI_SRC, WEB_SRC } from "./source-files.ts";

const DECLARATION = /^\s*(--xom-[a-z0-9_-]+)\s*:/gm;
const REFERENCE = /(?:var\(\s*|["'`])(--xom-[a-z0-9_-]+)(?=[\s,)"'`])/g;
const SOURCE_PATTERN = "**/*.{css,ts,tsx}";

const KNOWN_UNDEFINED_IN_WEB = new Map([["--xom-dock-height", "src/app/globals.css"]]);

type Reference = { name: string; file: string };

function declaredTokens(): Set<string> {
  return new Set([...readText(TOKENS_CSS).matchAll(DECLARATION)].map((match) => match[1] as string));
}

function references(root: string): Reference[] {
  return listFiles(root, SOURCE_PATTERN).flatMap((file) =>
    [...readText(file).matchAll(REFERENCE)].map((match) => ({
      name: match[1] as string,
      file: relativeTo(root, file),
    })),
  );
}

function undefinedNames(root: string): string[] {
  const declared = declaredTokens();
  return [
    ...new Set(
      references(root)
        .filter(({ name }) => !declared.has(name))
        .map(({ name }) => name),
    ),
  ];
}

describe("token references", () => {
  test("tokens.css declares the variables the checks rely on", () => {
    const declared = declaredTokens();
    for (const name of [
      "--xom-color-text",
      "--xom-space-1_5",
      "--xom-shadow-button-accent",
      "--xom-duration-instant",
    ]) {
      expect(declared.has(name)).toBe(true);
    }
  });

  test("the checks find the variables the components use", () => {
    expect(references(UI_SRC).length).toBeGreaterThan(0);
    expect(references(WEB_SRC).length).toBeGreaterThan(0);
  });

  test("every --xom variable used in packages/ui/src exists in tokens.css", () => {
    expect(undefinedNames(UI_SRC)).toEqual([]);
  });

  test("every --xom variable used in apps/web/src exists in tokens.css, apart from the known one", () => {
    expect(undefinedNames(WEB_SRC).filter((name) => !KNOWN_UNDEFINED_IN_WEB.has(name))).toEqual([]);
  });

  test("the known undefined variable in apps/web is still used, otherwise remove it from the list", () => {
    const missing = undefinedNames(WEB_SRC);
    expect([...KNOWN_UNDEFINED_IN_WEB.keys()].filter((name) => !missing.includes(name))).toEqual([]);
  });
});
