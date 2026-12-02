import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

export const UI_ROOT = join(import.meta.dir, "../..");
export const UI_SRC = join(UI_ROOT, "src");
export const WEB_SRC = join(UI_ROOT, "../../apps/web/src");
export const TOKENS_CSS = join(UI_ROOT, "tokens/tokens.css");

export function listFiles(root: string, pattern: string): string[] {
  return [...new Bun.Glob(pattern).scanSync({ cwd: root, absolute: true })].sort();
}

export function readText(file: string): string {
  return readFileSync(file, "utf8");
}

export function relativeTo(root: string, file: string): string {
  return relative(root, file);
}
