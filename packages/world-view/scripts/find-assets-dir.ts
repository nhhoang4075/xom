import { existsSync } from "node:fs";
import { join } from "node:path";

export function findAssetsDir(repoRoot: string): string | null {
  const candidates: string[] = [];
  if (process.env.XOM_ASSETS_PRIVATE) candidates.push(process.env.XOM_ASSETS_PRIVATE);
  candidates.push(join(repoRoot, "assets-private"));
  const common = Bun.spawnSync(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: repoRoot,
  });
  if (common.exitCode === 0) candidates.push(join(common.stdout.toString().trim(), "..", "assets-private"));
  return candidates.find((d) => existsSync(join(d, "limezu-full"))) ?? null;
}
