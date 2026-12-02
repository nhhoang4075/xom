import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import * as ts from "typescript";

const ROOT = join(import.meta.dir, "..");
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx"]);
const SKIPPED_DIRECTORIES = new Set(["node_modules", ".claude", ".git"]);
const GENERATED_PATHS = ["contracts", "docs", "packages/db/drizzle"];
const KEPT_MARKERS = ["biome-ignore", "@ts-expect-error", "@ts-ignore", "TODO(spec"];
const FILE_HEADER = "file header";
const USAGE = "Usage: bun run scripts/strip-comments.ts <path...> [--write] [--check] [--record <file.md>]";
const OWN_LINE_COMMENT_PATTERN = /^\s*(\/\/|\/\*|\*\s|\*\/)/;

const COMMENT_TOKENS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.SingleLineCommentTrivia,
  ts.SyntaxKind.MultiLineCommentTrivia,
]);

const LEAF_TEXT_KINDS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.Identifier,
  ts.SyntaxKind.PrivateIdentifier,
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.BigIntLiteral,
  ts.SyntaxKind.RegularExpressionLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
  ts.SyntaxKind.JsxTextAllWhiteSpaces,
]);

export type CommentKind = "jsdoc" | "block" | "line" | "jsx" | "trailing";

export interface FoundComment {
  readonly start: number;
  readonly end: number;
  readonly kind: CommentKind;
  readonly text: string;
  readonly line: number;
  readonly attachedTo: string;
  readonly kept: boolean;
  readonly container: readonly [number, number] | undefined;
}

export interface StripResult {
  readonly text: string;
  readonly removed: FoundComment[];
  readonly kept: FoundComment[];
}

interface RecordEntry {
  readonly file: string;
  readonly comments: readonly FoundComment[];
}

type Range = [number, number];

interface Visitor {
  readonly sourceFile: ts.SourceFile;
  readonly text: string;
  readonly found: Map<number, FoundComment>;
}

export function findComments(sourceText: string, fileName: string): FoundComment[] {
  const sourceFile = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  const visitor: Visitor = { sourceFile, text: sourceText, found: new Map() };
  visitNode(visitor, sourceFile, FILE_HEADER);
  return [...visitor.found.values()].sort((a, b) => a.start - b.start);
}

function visitNode(visitor: Visitor, node: ts.Node, enclosing: string): void {
  const children: ts.Node[] = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  const label = declarationName(node) ?? enclosing;

  if (children.length === 0) {
    if (!LEAF_TEXT_KINDS.has(node.kind)) {
      scanRange(visitor, node, node.getStart(visitor.sourceFile), node.end, label, false);
    }
    return;
  }

  let cursor = node.pos;
  for (const [index, child] of children.entries()) {
    const attachedTo = declarationName(child) ?? label;
    const headerGap = index === 0 && ts.isSourceFile(node);
    scanRange(visitor, node, cursor, child.getStart(visitor.sourceFile), attachedTo, headerGap);
    visitNode(visitor, child, label);
    cursor = child.end;
  }
  scanRange(visitor, node, cursor, node.end, label, false);
}

function declarationName(node: ts.Node): string | undefined {
  if (ts.isVariableStatement(node)) {
    const first = node.declarationList.declarations[0];
    return first && ts.isIdentifier(first.name) ? first.name.text : undefined;
  }
  const name = (node as { name?: ts.Node }).name;
  return name && ts.isIdentifier(name) ? name.text : undefined;
}

function scanRange(
  visitor: Visitor,
  owner: ts.Node,
  start: number,
  end: number,
  attachedTo: string,
  headerGap: boolean,
): void {
  if (end <= start) return;
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    visitor.text,
    undefined,
    start,
    end - start,
  );
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (COMMENT_TOKENS.has(token)) {
      recordComment(visitor, owner, scanner.getTokenStart(), scanner.getTokenEnd(), attachedTo, headerGap);
    }
  }
}

function recordComment(
  visitor: Visitor,
  owner: ts.Node,
  start: number,
  end: number,
  attachedTo: string,
  headerGap: boolean,
): void {
  if (visitor.found.has(start)) return;
  const raw = visitor.text.slice(start, end);
  const container: Range | undefined =
    ts.isJsxExpression(owner) && owner.expression === undefined
      ? [owner.getStart(visitor.sourceFile), owner.end]
      : undefined;
  const kind = classifyComment(raw, isTrailing(visitor.text, start), container !== undefined);
  visitor.found.set(start, {
    start,
    end,
    kind,
    text: commentBody(raw),
    line: lineOf(visitor.text, start),
    attachedTo: headerGap && kind !== "jsdoc" ? FILE_HEADER : attachedTo,
    kept: KEPT_MARKERS.some((marker) => raw.includes(marker)),
    container,
  });
}

function classifyComment(raw: string, trailing: boolean, inJsxContainer: boolean): CommentKind {
  if (inJsxContainer) return "jsx";
  if (trailing) return "trailing";
  if (raw.startsWith("//")) return "line";
  return raw.startsWith("/**") && raw !== "/**/" ? "jsdoc" : "block";
}

function isTrailing(text: string, start: number): boolean {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  return text.slice(lineStart, start).trim() !== "";
}

function lineOf(text: string, position: number): number {
  return text.slice(0, position).split("\n").length;
}

function commentBody(raw: string): string {
  if (raw.startsWith("//")) return raw.slice(2).trim();
  return raw
    .replace(/^\/\*\*?/, "")
    .replace(/\*\/$/, "")
    .split("\n")
    .map((line) => line.replace(/^\s*\*/, "").trim())
    .filter((line) => line !== "")
    .join(" ");
}

export function stripComments(sourceText: string, fileName: string): StripResult {
  const comments = findComments(sourceText, fileName);
  const removed = comments.filter((comment) => !comment.kept);
  const kept = comments.filter((comment) => comment.kept);
  const ranges = mergeRanges(removed.map((comment) => removalRange(sourceText, comment, kept)));
  return { text: applyRanges(sourceText, ranges), removed, kept };
}

function removalRange(text: string, comment: FoundComment, kept: readonly FoundComment[]): Range {
  const container = comment.container;
  if (container && !kept.some((other) => other.start >= container[0] && other.end <= container[1])) {
    return expandToWholeLine(text, container[0], container[1]);
  }
  const start = comment.kind === "trailing" ? trimmedStart(text, comment.start) : comment.start;
  return expandToWholeLine(text, start, comment.end);
}

function trimmedStart(text: string, start: number): number {
  let position = start;
  while (position > 0 && (text[position - 1] === " " || text[position - 1] === "\t")) position--;
  return position;
}

function expandToWholeLine(text: string, start: number, end: number): Range {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", end);
  const lineEnd = newline === -1 ? text.length : newline;
  const onlyWhitespaceBefore = text.slice(lineStart, start).trim() === "";
  const onlyWhitespaceAfter = text.slice(end, lineEnd).trim() === "";
  if (!onlyWhitespaceBefore || !onlyWhitespaceAfter) return [start, end];
  return [lineStart, newline === -1 ? text.length : newline + 1];
}

function mergeRanges(ranges: readonly Range[]): Range[] {
  const merged: Range[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function applyRanges(text: string, ranges: readonly Range[]): string {
  let output = "";
  let cursor = 0;
  for (const [start, end] of ranges) {
    output += text.slice(cursor, start);
    cursor = end;
  }
  return output + text.slice(cursor);
}

export function findRegexDisagreements(sourceText: string, comments: readonly FoundComment[]): string[] {
  const regexLines = new Set<number>();
  sourceText.split("\n").forEach((line, index) => {
    if (OWN_LINE_COMMENT_PATTERN.test(line)) regexLines.add(index + 1);
  });

  const coveredLines = new Set<number>();
  const ownLineStarts = new Set<number>();
  for (const comment of comments) {
    const lineStart = sourceText.lastIndexOf("\n", comment.start - 1) + 1;
    if (sourceText.slice(lineStart, comment.start).trim() === "") ownLineStarts.add(comment.line);
    const spanLines = sourceText.slice(comment.start, comment.end).split("\n").length;
    for (let line = comment.line; line < comment.line + spanLines; line++) coveredLines.add(line);
  }

  const problems: string[] = [];
  for (const line of regexLines) {
    if (!coveredLines.has(line)) problems.push(`line ${line}: regex matches a comment line, AST finds none`);
  }
  for (const line of ownLineStarts) {
    if (!regexLines.has(line)) problems.push(`line ${line}: AST finds a comment, regex does not match`);
  }
  return problems;
}

export function renderRecord(entries: readonly RecordEntry[]): string {
  const folders = new Map<string, RecordEntry[]>();
  for (const entry of entries) {
    const folder = dirname(entry.file);
    folders.set(folder, [...(folders.get(folder) ?? []), entry]);
  }

  const lines = [
    "# Comment record",
    "",
    "Captured by scripts/strip-comments.ts before the comments were removed. Text is copied as written.",
    "",
  ];
  for (const folder of [...folders.keys()].sort()) {
    lines.push(`## ${folder}`, "");
    const folderEntries = [...(folders.get(folder) ?? [])].sort((a, b) => a.file.localeCompare(b.file));
    for (const entry of folderEntries) {
      lines.push(`### ${entry.file}`, "");
      for (const comment of entry.comments) {
        lines.push(
          `- line ${comment.line}, ${comment.kind}, attached to \`${comment.attachedTo}\`: ${comment.text}`,
        );
      }
      lines.push("");
    }
  }
  return `${lines.join("\n")}\n`;
}

export function collectSourceFiles(paths: readonly string[]): string[] {
  return paths
    .flatMap((path) => listSourceFiles(resolve(path)))
    .filter((file) => !isGenerated(file))
    .sort();
}

function listSourceFiles(path: string): string[] {
  if (statSync(path).isFile()) return SOURCE_EXTENSIONS.has(extname(path)) ? [path] : [];
  return readdirSync(path).flatMap((entry) =>
    SKIPPED_DIRECTORIES.has(entry) ? [] : listSourceFiles(join(path, entry)),
  );
}

function isGenerated(file: string): boolean {
  const path = relative(ROOT, file);
  return GENERATED_PATHS.some((generated) => path === generated || path.startsWith(`${generated}/`));
}

function displayPath(file: string): string {
  const path = relative(ROOT, file);
  return path.startsWith("..") ? file : path;
}

interface Options {
  readonly paths: string[];
  readonly write: boolean;
  readonly check: boolean;
  readonly record: string | undefined;
}

function parseArgs(argv: readonly string[]): Options | undefined {
  const paths: string[] = [];
  let write = false;
  let check = false;
  let record: string | undefined;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--write") write = true;
    else if (arg === "--check") check = true;
    else if (arg === "--record") {
      record = argv[index + 1];
      if (record === undefined) return undefined;
      index++;
    } else if (arg !== undefined) paths.push(arg);
  }
  return paths.length > 0 ? { paths, write, check, record } : undefined;
}

function runCheck(files: readonly string[]): number {
  let problems = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const comments = findComments(text, file);
    const label = displayPath(file);
    for (const comment of comments) {
      if (comment.kept) {
        console.log(`kept ${label}:${comment.line} ${comment.kind}: ${comment.text}`);
      } else {
        problems++;
        console.log(`remaining ${label}:${comment.line} ${comment.kind}: ${comment.text}`);
      }
    }
    for (const message of findRegexDisagreements(text, comments)) {
      problems++;
      console.log(`disagreement ${label}: ${message}`);
    }
  }
  console.log(`${files.length} file(s) checked, ${problems} problem(s)`);
  return problems === 0 ? 0 : 1;
}

interface Outcome {
  readonly file: string;
  readonly source: string;
  readonly result: StripResult;
}

function writeRecord(recordPath: string, outcomes: readonly Outcome[]): void {
  const entries = outcomes
    .filter((outcome) => outcome.result.removed.length > 0)
    .map((outcome) => ({ file: displayPath(outcome.file), comments: outcome.result.removed }));
  const target = resolve(recordPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, renderRecord(entries));
}

function applyChanges(outcomes: readonly Outcome[]): number {
  const changed = outcomes.filter((outcome) => outcome.result.text !== outcome.source);
  for (const outcome of changed) writeFileSync(outcome.file, outcome.result.text);
  if (changed.length > 0) {
    const format = Bun.spawnSync(
      ["bunx", "biome", "format", `--config-path=${ROOT}`, "--write", ...changed.map((o) => o.file)],
      { cwd: ROOT, stdout: "inherit", stderr: "inherit" },
    );
    if (format.exitCode !== 0) return 1;
  }
  console.log(`rewrote ${changed.length} file(s)`);
  return 0;
}

function main(argv: readonly string[]): number {
  const options = parseArgs(argv);
  if (!options) {
    console.error(USAGE);
    return 2;
  }
  const files = collectSourceFiles(options.paths);
  if (options.check) return runCheck(files);

  const outcomes: Outcome[] = files.map((file) => {
    const source = readFileSync(file, "utf8");
    return { file, source, result: stripComments(source, file) };
  });

  let removedTotal = 0;
  let keptTotal = 0;
  for (const { file, result } of outcomes) {
    removedTotal += result.removed.length;
    keptTotal += result.kept.length;
    if (result.removed.length + result.kept.length > 0) {
      console.log(`${displayPath(file)}: removed ${result.removed.length}, kept ${result.kept.length}`);
    }
    for (const comment of result.kept) {
      console.log(`  kept ${displayPath(file)}:${comment.line} ${comment.kind}: ${comment.text}`);
    }
  }
  console.log(`${files.length} file(s), ${removedTotal} comment(s) to remove, ${keptTotal} kept`);

  if (options.record) writeRecord(options.record, outcomes);
  if (!options.write) {
    console.log("Dry run: nothing written. Add --write to strip.");
    return 0;
  }
  return applyChanges(outcomes);
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
