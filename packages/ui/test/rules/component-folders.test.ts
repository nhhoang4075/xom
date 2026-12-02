import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readText, UI_SRC } from "./source-files.ts";

const NOT_COMPONENT_FOLDERS = new Set(["shared"]);
const README_HEADINGS = [
  "## Purpose",
  "## Props",
  "## States",
  "## Accessibility",
  "## Tokens",
  "## Testing",
];

const componentFolders = readdirSync(UI_SRC, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !NOT_COMPONENT_FOLDERS.has(entry.name))
  .map((entry) => entry.name)
  .sort();

describe("packages/ui/src component folders", () => {
  test("there are component folders to check", () => {
    expect(componentFolders.length).toBeGreaterThan(0);
  });

  test("each has a README.md and an index.ts", () => {
    const missing = componentFolders.flatMap((name) =>
      ["README.md", "index.ts"]
        .filter((file) => !existsSync(join(UI_SRC, name, file)))
        .map((file) => `${name}/${file}`),
    );
    expect(missing).toEqual([]);
  });

  test("each has a component file named after its folder", () => {
    const missing = componentFolders.filter((name) => !existsSync(join(UI_SRC, name, `${name}.tsx`)));
    expect(missing).toEqual([]);
  });

  test("each README follows the template headings", () => {
    const incomplete = componentFolders.flatMap((name) => {
      const readme = readText(join(UI_SRC, name, "README.md"));
      return README_HEADINGS.filter((heading) => !readme.includes(`\n${heading}\n`)).map(
        (heading) => `${name}: ${heading}`,
      );
    });
    expect(incomplete).toEqual([]);
  });

  test("each is exported from src/index.ts", () => {
    const entry = readText(join(UI_SRC, "index.ts"));
    const missing = componentFolders.filter((name) => !entry.includes(`export * from "./${name}/index.ts";`));
    expect(missing).toEqual([]);
  });
});
