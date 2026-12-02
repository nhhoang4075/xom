import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tokens from "@xom/ui/tokens.json";
import { tokenReference, tokenVariable } from "#src/lib/design/token-variables.ts";

const tokensCss = readFileSync(fileURLToPath(import.meta.resolve("@xom/ui/tokens.css")), "utf8");

function declared(name: string): boolean {
  return new RegExp(`^\\s*${name}\\s*:`, "m").test(tokensCss);
}

const groups: [string, string, string[]][] = [
  ["color", "color", Object.keys(tokens.color.light)],
  ["shadow", "shadow", Object.keys(tokens.shadow.light)],
  ["text", "text", Object.keys(tokens.text)],
  ["space", "space", Object.keys(tokens.space)],
  ["radius", "radius", Object.keys(tokens.radius)],
  ["blur", "blur", Object.keys(tokens.blur)],
  ["opacity", "opacity", Object.keys(tokens.opacity)],
  ["z", "z", Object.keys(tokens.z)],
  ["breakpoint", "breakpoint", Object.keys(tokens.breakpoint)],
  ["size", "size", Object.keys(tokens.size)],
  ["font-weight", "font weight", Object.keys(tokens.font.weight)],
  ["duration", "motion duration", Object.keys(tokens.motion.duration)],
  ["ease", "motion easing", Object.keys(tokens.motion.easing)],
  ["font", "font family", ["sans", "serif", "mono"]],
];

describe("tokenVariable", () => {
  test("builds the name with the group prefix and turns dots into underscores", () => {
    expect(tokenVariable("color", "bg-subtle")).toBe("--xom-color-bg-subtle");
    expect(tokenVariable("space", "1.5")).toBe("--xom-space-1_5");
    expect(tokenVariable("palette-gray", "100")).toBe("--xom-palette-gray-100");
  });

  test("tokenReference wraps the name in var()", () => {
    expect(tokenReference("radius", "md")).toBe("var(--xom-radius-md)");
  });

  for (const [group, label, keys] of groups) {
    test(`every ${label} token resolves to a variable declared in tokens.css`, () => {
      const missing = keys.filter((key) => !declared(tokenVariable(group, key)));
      expect(missing).toEqual([]);
    });
  }

  test("every text token also has line height and tracking variables", () => {
    const missing = Object.keys(tokens.text).flatMap((key) =>
      ["lh", "tracking"].filter((suffix) => !declared(tokenVariable("text", `${key}-${suffix}`))),
    );
    expect(missing).toEqual([]);
  });

  test("every palette shade resolves to a variable declared in tokens.css", () => {
    const missing = Object.entries(tokens.palette).flatMap(([hue, shades]) =>
      Object.keys(shades).filter((shade) => !declared(tokenVariable(`palette-${hue}`, shade))),
    );
    expect(missing).toEqual([]);
  });
});
