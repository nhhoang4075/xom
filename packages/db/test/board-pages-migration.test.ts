import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { runMigrations } from "#src/migrate.ts";

const DB_NAME = `${process.env.TEST_DB_NAME ?? "xom_contract_test"}_board_pages`;
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);
const FOLDER = join(import.meta.dir, "../drizzle");
const LAST_TAG = "0020_board_pages";

let raw: SQL;
let scratch: string;

const id = (n: number) => `019a2b3c-4d5e-7f60-8a1b-2c3d4e5f62${String(n).padStart(2, "0")}`;
const USER = id(1);
const SPACE = id(10);
const OTHER_SPACE = id(11);
const FIRST_BOARD = id(20);
const SECOND_BOARD = id(21);
const UNOPENED_BOARD = id(22);
const OTHER_SPACE_BOARD = id(23);
const SHELF = id(24);
const docName = (space: string, item: string) => `space/${space}/board/${item}`;

async function migrateUpToPrevious(url: string) {
  const journal = JSON.parse(readFileSync(join(FOLDER, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const before = journal.entries.slice(
    0,
    journal.entries.findIndex((e) => e.tag === LAST_TAG),
  );
  scratch = mkdtempSync(join(tmpdir(), "xom-board-pages-"));
  mkdirSync(join(scratch, "meta"));
  for (const entry of before)
    copyFileSync(join(FOLDER, `${entry.tag}.sql`), join(scratch, `${entry.tag}.sql`));
  writeFileSync(join(scratch, "meta/_journal.json"), JSON.stringify({ ...journal, entries: before }));
  const client = new SQL(url, { max: 1 });
  try {
    await migrate(drizzle({ client }), { migrationsFolder: scratch });
  } finally {
    await client.close();
  }
}

async function insertBoard(item: string, space: string, at: string) {
  await raw.unsafe(
    `INSERT INTO space_items (id, space_id, item_key, tx, ty, created_at) VALUES ('${item}', '${space}', 'whiteboard', 1, 1, '${at}')`,
  );
}

async function insertDoc(space: string, item: string, at: string) {
  await raw.unsafe(
    `INSERT INTO collab_docs (name, space_id, kind, yjs_state, created_at, updated_at)
     VALUES ('${docName(space, item)}', '${space}', 'board', '\\x0102', '${at}', '${at}')`,
  );
}

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  await admin.close();
  await migrateUpToPrevious(URL);
  raw = new SQL(URL, { max: 2 });
  await raw.unsafe(
    `INSERT INTO users (id, handle, email, display_name) VALUES ('${USER}', 'owner_1', 'u@ex.vn', 'U')`,
  );
  for (const space of [SPACE, OTHER_SPACE]) {
    await raw.begin(async (tx) => {
      await tx.unsafe(
        `INSERT INTO spaces (id, name, template_key, created_by) VALUES ('${space}', 'Xóm', 'team_office', '${USER}')`,
      );
      await tx.unsafe(
        `INSERT INTO space_members (space_id, user_id, role) VALUES ('${space}', '${USER}', 'owner')`,
      );
    });
  }
  await insertBoard(SECOND_BOARD, SPACE, "2026-11-02T00:00:00Z");
  await insertBoard(FIRST_BOARD, SPACE, "2026-11-01T00:00:00Z");
  await insertBoard(UNOPENED_BOARD, SPACE, "2026-11-03T00:00:00Z");
  await insertBoard(OTHER_SPACE_BOARD, OTHER_SPACE, "2026-11-01T00:00:00Z");
  await raw.unsafe(
    `INSERT INTO items (item_key, kind, name, price, footprint_w, footprint_h, utility, scenery, min_space_level, max_level, data)
     VALUES ('shelf_x', 'furniture', 'Kệ', 10, 1, 1, 0, 0, 1, 1, '{}'::jsonb) ON CONFLICT DO NOTHING`,
  );
  await raw.unsafe(
    `INSERT INTO space_items (id, space_id, item_key, tx, ty) VALUES ('${SHELF}', '${SPACE}', 'shelf_x', 2, 2)`,
  );
  await insertDoc(SPACE, FIRST_BOARD, "2026-11-05T00:00:00Z");
  await insertDoc(SPACE, SECOND_BOARD, "2026-11-06T00:00:00Z");
  await insertDoc(OTHER_SPACE, OTHER_SPACE_BOARD, "2026-11-07T00:00:00Z");
  await raw.unsafe(
    `INSERT INTO collab_docs (name, space_id, kind, yjs_state) VALUES ('${docName(SPACE, id(99))}', '${SPACE}', 'board', '\\x03')`,
  );
  await runMigrations(URL);
});

afterAll(async () => {
  await raw?.close();
  rmSync(scratch, { recursive: true, force: true });
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("migration 0020: every saved board drawing becomes a page", () => {
  test("a page takes the id of the old board item and the dates of its doc", async () => {
    const rows: { id: string; space_id: string; name: string; created_at: Date; updated_at: Date }[] =
      await raw`SELECT id, space_id, name, created_at, updated_at FROM board_pages ORDER BY id`;
    expect(rows.map((r) => r.id)).toEqual([FIRST_BOARD, SECOND_BOARD, OTHER_SPACE_BOARD]);
    expect(rows.find((r) => r.id === FIRST_BOARD)?.updated_at.toISOString()).toBe("2026-11-05T00:00:00.000Z");
    expect(rows.find((r) => r.id === FIRST_BOARD)?.created_at.toISOString()).toBe("2026-11-05T00:00:00.000Z");
  });

  test("pages are named Trang 1, Trang 2 in the order the boards were placed, per xóm", async () => {
    const rows: { id: string; name: string }[] = await raw`SELECT id, name FROM board_pages`;
    const name = (item: string) => rows.find((r) => r.id === item)?.name;
    expect(name(FIRST_BOARD)).toBe("Trang 1");
    expect(name(SECOND_BOARD)).toBe("Trang 2");
    expect(name(OTHER_SPACE_BOARD)).toBe("Trang 1");
  });

  test("the board shows the page with its own id; a board with no doc and a non-board item get none", async () => {
    const rows: { id: string; board_page_id: string | null }[] =
      await raw`SELECT id, board_page_id FROM space_items`;
    const page = (item: string) => rows.find((r) => r.id === item)?.board_page_id;
    expect(page(FIRST_BOARD)).toBe(FIRST_BOARD);
    expect(page(SECOND_BOARD)).toBe(SECOND_BOARD);
    expect(page(OTHER_SPACE_BOARD)).toBe(OTHER_SPACE_BOARD);
    expect(page(UNOPENED_BOARD)).toBeNull();
    expect(page(SHELF)).toBeNull();
  });

  test("no doc is renamed, copied or removed and a doc without a board gets no page", async () => {
    const docs: { name: string }[] = await raw`SELECT name FROM collab_docs ORDER BY name`;
    expect(docs).toHaveLength(4);
    expect(docs.map((d) => d.name)).toContain(docName(SPACE, FIRST_BOARD));
    const pages: { id: string }[] = await raw`SELECT id FROM board_pages`;
    expect(pages.map((p) => p.id)).not.toContain(id(99));
  });

  test("a page can be shown on one board only and only a board of its own xóm", async () => {
    const errnoOf = async (sql: string) => {
      try {
        await raw.unsafe(sql);
      } catch (e) {
        return (e as { errno?: string }).errno;
      }
      return "no error";
    };
    expect(
      await errnoOf(`UPDATE space_items SET board_page_id = '${FIRST_BOARD}' WHERE id = '${UNOPENED_BOARD}'`),
    ).toBe("23505");
    await raw.unsafe(
      `INSERT INTO board_pages (id, space_id, name) VALUES ('${id(30)}', '${OTHER_SPACE}', 'Free page')`,
    );
    expect(
      await errnoOf(`UPDATE space_items SET board_page_id = '${id(30)}' WHERE id = '${UNOPENED_BOARD}'`),
    ).toBe("23503");
  });
});
