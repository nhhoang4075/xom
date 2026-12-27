import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, posix, relative, sep } from "node:path";
import { createR2ObjectStore, type Env } from "@xom/adapters";
import type { ObjectStore } from "@xom/core/ports/object-store";

export const ASSETS_CACHE_CONTROL = "public, max-age=3600";
export const ASSETS_KEY_PREFIX = "world";

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

const ALLOWED_ASSET_PATHS = [
  /^team_office-[^/]+\.png$/,
  /^team_office\/items\/[^/]+\.png$/,
  /^art\/[^/]+\.png$/,
  /^avatars\/(?:body|outfit|hair)\/[^/]+\.png$/,
];

export function contentTypeFor(filePath: string): string {
  return MIME_BY_EXT[extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

export function collectAssetFiles(rootDir: string): string[] {
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) {
    throw new Error(`Assets directory does not exist: ${rootDir}`);
  }
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = relative(rootDir, full).split(sep).join(posix.sep);
        files.push(rel);
      }
    }
  };
  walk(rootDir);
  files.sort();
  if (files.length === 0) {
    throw new Error(`Assets directory is empty: ${rootDir}. Run "bun run assets:build" first.`);
  }
  const invalidFiles = files.filter((file) => !ALLOWED_ASSET_PATHS.some((pattern) => pattern.test(file)));
  if (invalidFiles.length > 0) {
    throw new Error(`Unsupported world asset paths: ${invalidFiles.join(", ")}`);
  }
  return files;
}

export async function publishWorldAssets({
  dir,
  store,
  prefix = ASSETS_KEY_PREFIX,
  cacheControl = ASSETS_CACHE_CONTROL,
}: {
  dir: string;
  store: Pick<ObjectStore, "put">;
  prefix?: string;
  cacheControl?: string;
}): Promise<{ uploaded: string[] }> {
  if (!store.put) throw new Error("ObjectStore does not support direct put");
  const files = collectAssetFiles(dir);
  const uploaded: string[] = [];
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  for (const rel of files) {
    const key = cleanPrefix ? `${cleanPrefix}/${rel}` : rel;
    const body = new Uint8Array(readFileSync(join(dir, rel)));
    await store.put(key, body, {
      contentType: contentTypeFor(rel),
      cacheControl,
    });
    uploaded.push(key);
  }
  return { uploaded };
}

export async function runPublishCli(
  env: Env,
  dir: string,
  log: (line: string) => void = console.log,
  makeStore: (env: Env) => Pick<ObjectStore, "put"> & { bucket?: string } = (e) =>
    createR2ObjectStore(e, undefined, "R2_ASSETS_BUCKET"),
): Promise<{ uploaded: string[] }> {
  const store = makeStore(env);
  const result = await publishWorldAssets({ dir, store });
  const bucketLabel = store.bucket ?? env.R2_ASSETS_BUCKET ?? "r2";
  log(`Published ${result.uploaded.length} world assets to ${bucketLabel} under ${ASSETS_KEY_PREFIX}/`);
  return result;
}

if (import.meta.main) {
  const repoRoot = join(import.meta.dir, "..");
  const dir = join(repoRoot, "apps/web/public/world");
  await runPublishCli(process.env, dir);
}
