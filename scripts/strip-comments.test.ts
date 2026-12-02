import { describe, expect, test } from "bun:test";
import { findComments, findRegexDisagreements, renderRecord, stripComments } from "./strip-comments.ts";

const strip = (source: string, fileName = "sample.tsx"): string => stripComments(source, fileName).text;

describe("stripComments", () => {
  test("removes own-line line comments", () => {
    expect(strip("const a = 1;\n// note\nconst b = 2;\n")).toBe("const a = 1;\nconst b = 2;\n");
  });

  test("removes own-line block comments", () => {
    expect(strip("/* note */\nconst a = 1;\n")).toBe("const a = 1;\n");
  });

  test("removes JSDoc blocks and keeps their text for the record", () => {
    const source = "/**\n * Create café.\n * @returns id\n */\nexport function make() {}\n";
    expect(strip(source)).toBe("export function make() {}\n");
    expect(findComments(source, "a.ts")[0]).toMatchObject({
      kind: "jsdoc",
      attachedTo: "make",
      line: 1,
      text: "Create café. @returns id",
    });
  });

  test("removes a trailing comment placed after a template literal", () => {
    const source = `const label = \`total \${count}\`; // café\nconst b = 1;\n`;
    expect(strip(source)).toBe(`const label = \`total \${count}\`;\nconst b = 1;\n`);
    expect(findComments(source, "a.ts")[0]).toMatchObject({ kind: "trailing", text: "café" });
  });

  test("removes a JSX comment and its whole line", () => {
    const source = "export const View = () => (\n  <div>\n    {/* note */}\n    <span />\n  </div>\n);\n";
    expect(strip(source)).toBe("export const View = () => (\n  <div>\n    <span />\n  </div>\n);\n");
    expect(findComments(source, "a.tsx")[0]).toMatchObject({ kind: "jsx", text: "note" });
  });

  test("leaves a comment-only catch block as an empty block", () => {
    expect(strip("try {\n  run();\n} catch {\n  // ignore\n}\n")).toBe("try {\n  run();\n} catch {\n}\n");
  });

  test("removes a comment inside an empty function body", () => {
    expect(strip("function f() {\n  /* nothing here */\n}\n")).toBe("function f() {\n}\n");
  });

  test("keeps biome-ignore, ts directive and TODO(spec) comments", () => {
    const source =
      "// biome-ignore lint/suspicious/noExplicitAny: test fixture\nconst a: any = 1;\n" +
      "// @ts-expect-error reason\nconst b = c;\n" +
      "// TODO(spec §3.2) later\nconst d = 1;\n";
    expect(strip(source, "a.ts")).toBe(source);
    const comments = findComments(source, "a.ts");
    expect(comments).toHaveLength(3);
    expect(comments.every((comment) => comment.kept)).toBe(true);
  });

  test("keeps the use client directive", () => {
    expect(strip('"use client";\n\n// note\nexport const x = 1;\n')).toBe(
      '"use client";\n\nexport const x = 1;\n',
    );
  });

  test("does not touch a string that contains a double slash", () => {
    expect(strip('const url = "https://example.test/a"; // link\n')).toBe(
      'const url = "https://example.test/a";\n',
    );
  });

  test("does not touch a string that contains a comment opener", () => {
    const source = 'const text = "/* not a comment */";\n';
    expect(strip(source)).toBe(source);
  });

  test("does not treat a regex literal containing a comment opener as a comment", () => {
    expect(strip("const pattern = /[/*]+/g; // real\n")).toBe("const pattern = /[/*]+/g;\n");
  });

  test("attaches a comment before the first statement to the file header", () => {
    expect(findComments("// header\nconst a = 1;\n", "a.ts")[0]).toMatchObject({
      kind: "line",
      attachedTo: "file header",
    });
  });
});

describe("findComments", () => {
  test("classifies line, block, jsdoc and trailing comments", () => {
    const source = "// line\n/* block */\n/** doc */\nconst a = 1; /* trailing */\n";
    expect(findComments(source, "a.ts").map((comment) => comment.kind)).toEqual([
      "line",
      "block",
      "jsdoc",
      "trailing",
    ]);
  });
});

describe("renderRecord", () => {
  test("groups entries by folder and file", () => {
    const removed = findComments("/**\n * Create café.\n */\nexport function make() {}\n", "a.ts");
    const record = renderRecord([{ file: "packages/x/src/a.ts", comments: removed }]);
    expect(record).toContain("## packages/x/src\n");
    expect(record).toContain("### packages/x/src/a.ts\n");
    expect(record).toContain("- line 1, jsdoc, attached to `make`: Create café.\n");
  });
});

describe("findRegexDisagreements", () => {
  test("reports nothing when the regex and the AST agree", () => {
    const source = "// note\nconst a = 1;\n/* multi\n * line\n */\nconst b = 2;\n";
    expect(findRegexDisagreements(source, findComments(source, "a.ts"))).toEqual([]);
  });

  test("reports a line that the regex matches but no comment covers", () => {
    const source = "const text = `\n// not a comment\n`;\n";
    const problems = findRegexDisagreements(source, findComments(source, "a.ts"));
    expect(problems).toEqual(["line 2: regex matches a comment line, AST finds none"]);
  });
});
