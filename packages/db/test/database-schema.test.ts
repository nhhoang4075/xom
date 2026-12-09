import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { sql } from "drizzle-orm";
import { createDb } from "#src/client.ts";
import { resolveDatabaseSchema } from "#src/database-schema.ts";

const DB_NAME = "xom_test_dbschema";
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);

let raw: SQL;

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  await admin.close();
  raw = new SQL(URL, { max: 2 });
  await raw.unsafe("CREATE SCHEMA dev");
});

afterAll(async () => {
  await raw?.close();
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("DATABASE_SCHEMA", () => {
  test("unset or empty means the default schema", () => {
    expect(resolveDatabaseSchema(undefined)).toBeUndefined();
    expect(resolveDatabaseSchema("")).toBeUndefined();
  });

  test("a valid name is returned unchanged", () => {
    expect(resolveDatabaseSchema("dev")).toBe("dev");
    expect(resolveDatabaseSchema("_a1")).toBe("_a1");
    expect(resolveDatabaseSchema("a".repeat(63))).toBe("a".repeat(63));
  });

  test("an invalid name is rejected", () => {
    for (const bad of ["dev; drop schema public", "Dev", "1dev", "de-v", 'de"v', "a".repeat(64)]) {
      expect(() => resolveDatabaseSchema(bad)).toThrow("DATABASE_SCHEMA");
    }
    expect(() => createDb(URL, { databaseSchema: "dev; drop schema public" })).toThrow("DATABASE_SCHEMA");
  });

  test("every pooled connection resolves unqualified tables in the schema", async () => {
    const { db, client, close } = createDb(URL, { max: 4, databaseSchema: "dev" });
    try {
      const paths = await Promise.all(Array.from({ length: 8 }, () => client.unsafe("SHOW search_path")));
      for (const p of paths) expect(p[0].search_path).toBe("dev");
      await db.execute(sql`CREATE TABLE probe (id int PRIMARY KEY, label text)`);
      await db.execute(sql`INSERT INTO probe VALUES (1, 'x')`);
      const rows = await db.execute(sql`SELECT label FROM probe WHERE id = 1`);
      expect(rows[0]?.label).toBe("x");
      const where = await raw.unsafe(
        "SELECT table_schema FROM information_schema.tables WHERE table_name = 'probe'",
      );
      expect(where.map((r: { table_schema: string }) => r.table_schema)).toEqual(["dev"]);
    } finally {
      await close();
    }
  });

  test("without the option the schema stays public", async () => {
    const prev = process.env.DATABASE_SCHEMA;
    delete process.env.DATABASE_SCHEMA;
    const { db, close } = createDb(URL, { max: 1 });
    try {
      const rows = await db.execute(sql`SELECT current_schema() AS s`);
      expect(rows[0]?.s).toBe("public");
    } finally {
      await close();
      if (prev !== undefined) process.env.DATABASE_SCHEMA = prev;
    }
  });
});
