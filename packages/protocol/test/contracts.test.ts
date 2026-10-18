import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { CONTRACTS_DIR, generateContracts } from "#scripts/gen-contracts.ts";

test("contracts/ khớp với schema (chạy `bun run contracts` nếu đỏ)", async () => {
  const files = generateContracts();
  const onDisk = readdirSync(join(CONTRACTS_DIR, "schemas")).map((f) => `schemas/${f}`);
  expect(onDisk.sort()).toEqual([...files.keys()].filter((k) => k.startsWith("schemas/")).sort());
  for (const [rel, content] of files) {
    const disk = await Bun.file(join(CONTRACTS_DIR, rel)).text();
    expect({ rel, same: disk === content }).toEqual({ rel, same: true });
  }
});

// x-xom-* fields are for machines: short ASCII codes, numbers or booleans. Prose belongs in summary/description.
test("trường x-xom-* chỉ chứa giá trị máy đọc (mã ASCII, số, boolean), không chứa câu chữ", () => {
  const bad: string[] = [];
  const check = (path: string, v: unknown) => {
    if (typeof v === "number" || typeof v === "boolean") return;
    if (typeof v === "string") {
      if (!/^[A-Za-z0-9_.:-]+$/.test(v)) bad.push(`${path} = ${JSON.stringify(v)}`);
      return;
    }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) check(`${path}.${k}`, x);
    else bad.push(`${path} = ${JSON.stringify(v)}`);
  };
  const walk = (path: string, node: unknown) => {
    if (!node || typeof node !== "object") return;
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("x-xom-")) check(`${path}.${k}`, v);
      else walk(`${path}.${k}`, v);
    }
  };
  const files = generateContracts();
  for (const name of ["openapi.yaml", "asyncapi.yaml"]) walk(name, Bun.YAML.parse(files.get(name) as string));
  expect(bad).toEqual([]);
});
