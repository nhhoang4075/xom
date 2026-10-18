import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { CONTRACTS_DIR, generateContracts } from "../scripts/gen-contracts.ts";

test("contracts/ khớp với schema (chạy `bun run contracts` nếu đỏ)", async () => {
  const files = generateContracts();
  const onDisk = readdirSync(join(CONTRACTS_DIR, "schemas")).map((f) => `schemas/${f}`);
  expect(onDisk.sort()).toEqual([...files.keys()].filter((k) => k.startsWith("schemas/")).sort());
  for (const [rel, content] of files) {
    const disk = await Bun.file(join(CONTRACTS_DIR, rel)).text();
    expect({ rel, same: disk === content }).toEqual({ rel, same: true });
  }
});
