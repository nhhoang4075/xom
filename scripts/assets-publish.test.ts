import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ObjectStore, PutObjectOptions } from "@xom/core/ports/object-store";
import {
  ASSETS_CACHE_CONTROL,
  collectAssetFiles,
  contentTypeFor,
  publishWorldAssets,
  runPublishCli,
} from "./assets-publish.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "xom-assets-publish-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("assets-publish", () => {
  test("uploads tilesets, item sheets and avatar layers under world/ with content type and cache control", async () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, "team_office/items"), { recursive: true });
    mkdirSync(join(dir, "avatars/body"), { recursive: true });
    mkdirSync(join(dir, "avatars/outfit"), { recursive: true });
    writeFileSync(join(dir, ".DS_Store"), "ignored");
    writeFileSync(join(dir, "team_office-floor.png"), new Uint8Array([137, 80, 78, 71]));
    writeFileSync(join(dir, "team_office/items/desk.png"), new Uint8Array([1, 2, 3]));
    mkdirSync(join(dir, "art"), { recursive: true });
    writeFileSync(join(dir, "art/sofa.png"), new Uint8Array([8, 9]));
    writeFileSync(join(dir, "avatars/body/skin-01.png"), new Uint8Array([4, 5]));
    writeFileSync(join(dir, "avatars/outfit/short.png"), new Uint8Array([6, 7]));

    const puts: { key: string; body: Uint8Array; options: PutObjectOptions }[] = [];
    const store: Pick<ObjectStore, "put"> = {
      async put(key, body, options) {
        puts.push({ key, body, options });
      },
    };

    const { uploaded } = await publishWorldAssets({ dir, store });
    expect(uploaded).toEqual([
      "world/art/sofa.png",
      "world/avatars/body/skin-01.png",
      "world/avatars/outfit/short.png",
      "world/team_office-floor.png",
      "world/team_office/items/desk.png",
    ]);
    expect(puts.map((p) => [p.key, p.options])).toEqual([
      ["world/art/sofa.png", { contentType: "image/png", cacheControl: ASSETS_CACHE_CONTROL }],
      ["world/avatars/body/skin-01.png", { contentType: "image/png", cacheControl: ASSETS_CACHE_CONTROL }],
      ["world/avatars/outfit/short.png", { contentType: "image/png", cacheControl: ASSETS_CACHE_CONTROL }],
      ["world/team_office-floor.png", { contentType: "image/png", cacheControl: ASSETS_CACHE_CONTROL }],
      ["world/team_office/items/desk.png", { contentType: "image/png", cacheControl: ASSETS_CACHE_CONTROL }],
    ]);
    expect(ASSETS_CACHE_CONTROL).toBe("public, max-age=3600");
    expect(contentTypeFor("file.json")).toBe("application/json");
    expect(contentTypeFor("file.bin")).toBe("application/octet-stream");
  });

  test("refuses an empty or missing assets directory", async () => {
    const empty = makeTempDir();
    writeFileSync(join(empty, ".DS_Store"), "only hidden");
    const store: Pick<ObjectStore, "put"> = {
      async put() {},
    };
    expect(() => collectAssetFiles(empty)).toThrow("empty");
    await expect(publishWorldAssets({ dir: empty, store })).rejects.toThrow("empty");
    await expect(publishWorldAssets({ dir: join(empty, "missing"), store })).rejects.toThrow(
      "does not exist",
    );
  });

  test("rejects unsupported paths before the first upload", async () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, "avatars/shoes"), { recursive: true });
    writeFileSync(join(dir, "team_office-floor.png"), new Uint8Array([1]));
    writeFileSync(join(dir, "avatars/shoes/boot.png"), new Uint8Array([2]));
    writeFileSync(join(dir, "unexpected.txt"), new Uint8Array([3]));
    const puts: string[] = [];
    const store: Pick<ObjectStore, "put"> = {
      async put(key) {
        puts.push(key);
      },
    };

    await expect(publishWorldAssets({ dir, store })).rejects.toThrow("Unsupported world asset paths");
    expect(puts).toEqual([]);
  });

  test("CLI output never prints credentials", async () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, "team_office-floor.png"), new Uint8Array([1, 2, 3]));
    const logs: string[] = [];
    const env = {
      R2_ACCOUNT_ID: "acct-secret-id-999",
      R2_ACCESS_KEY_ID: "ak-secret-key-888",
      R2_SECRET_ACCESS_KEY: "super-secret-value-0123456789abcdef0123456789",
      R2_ASSETS_BUCKET: "xom-assets",
    };

    await runPublishCli(
      env,
      dir,
      (line) => logs.push(line),
      () => ({
        bucket: env.R2_ASSETS_BUCKET,
        async put() {},
      }),
    );

    const output = logs.join("\n");
    expect(output).toContain("Published 1 world assets to xom-assets under world/");
    expect(output).not.toContain(env.R2_ACCOUNT_ID);
    expect(output).not.toContain(env.R2_ACCESS_KEY_ID);
    expect(output).not.toContain(env.R2_SECRET_ACCESS_KEY);
  });
});
