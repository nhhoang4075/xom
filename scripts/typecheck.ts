// Chạy `tsc --noEmit` cho mọi workspace có tsconfig.json (apps/* và packages/*).
// Chạy trong thư mục của từng workspace để dùng đúng phiên bản TypeScript đã ghim.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const dirs: string[] = [];
for (const group of ["apps", "packages"]) {
  const base = join(root, group);
  if (!existsSync(base)) continue;
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    const dir = join(base, entry.name);
    if (entry.isDirectory() && existsSync(join(dir, "tsconfig.json"))) dirs.push(dir);
  }
}
dirs.sort();

let failed = 0;
for (const dir of dirs) {
  console.log(`typecheck ${dir.slice(root.length + 1)}`);
  const proc = Bun.spawnSync(["bunx", "tsc", "--noEmit", "-p", "tsconfig.json"], {
    cwd: dir,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (proc.exitCode !== 0) failed++;
}
if (failed > 0) {
  console.error(`typecheck failed in ${failed} workspace(s)`);
  process.exit(1);
}
