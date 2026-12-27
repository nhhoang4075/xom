import { describe, expect, test } from "bun:test";
import { noteDocName } from "@xom/core/rules/collab-doc-name";
import { eq } from "drizzle-orm";
import {
  adjustWallet,
  createSpace,
  listCollabDocs,
  loadPlacedSpaceItems,
  purchaseSpaceItem,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("spaces_builtin_items");

async function newSpace(templateKey: string) {
  const owner = await signUp(`builtin_${templateKey}`);
  const space = await createSpace(deps, owner.user.id, {
    name: `Xóm ${templateKey}`,
    templateKey,
    visibility: "private",
    description: "",
  });
  const rows = await deps.db
    .select()
    .from(schema.spaceItems)
    .where(eq(schema.spaceItems.spaceId, space.spaceId));
  return { ownerId: owner.user.id, spaceId: space.spaceId, rows };
}

describe("built-in SpaceItems of a new xóm (spec/12 §4.5)", () => {
  test("team_office gets its template objects as built-in rows", async () => {
    const { spaceId, rows } = await newSpace("team_office");
    const zones = await deps.db.select().from(schema.zones).where(eq(schema.zones.spaceId, spaceId));
    const zoneKeyOf = new Map(zones.map((z) => [z.id, z.zoneKey]));
    const view = rows
      .map((r) => ({
        templateObjectKey: r.templateObjectKey,
        itemKey: r.itemKey,
        tx: r.tx,
        ty: r.ty,
        dir: r.dir,
        zoneKey: r.zoneId === null ? null : (zoneKeyOf.get(r.zoneId) ?? null),
        builtin: r.builtin,
        storedAt: r.storedAt,
        ledgerEntryId: r.ledgerEntryId,
        level: r.level,
      }))
      .sort((a, b) => String(a.templateObjectKey).localeCompare(String(b.templateObjectKey)));
    const common = { dir: "down", builtin: true, storedAt: null, ledgerEntryId: null, level: 1 } as const;
    expect(view).toEqual([
      { ...common, templateObjectKey: "lobby-cabinet", itemKey: "cabinet", tx: 30, ty: 1, zoneKey: null },
      { ...common, templateObjectKey: "lobby-calendar", itemKey: "calendar", tx: 36, ty: 1, zoneKey: null },
      {
        ...common,
        templateObjectKey: "meeting-a-whiteboard",
        itemKey: "whiteboard",
        tx: 7,
        ty: 3,
        zoneKey: "meeting-a",
      },
      {
        ...common,
        templateObjectKey: "meeting-b-note-board",
        itemKey: "note_board",
        tx: 22,
        ty: 4,
        zoneKey: "meeting-b",
      },
      {
        ...common,
        templateObjectKey: "meeting-b-recorder",
        itemKey: "recorder",
        tx: 16,
        ty: 5,
        zoneKey: "meeting-b",
      },
      {
        ...common,
        templateObjectKey: "meeting-b-whiteboard",
        itemKey: "whiteboard",
        tx: 19,
        ty: 3,
        zoneKey: "meeting-b",
      },
      { ...common, templateObjectKey: "pantry-radio", itemKey: "radio", tx: 4, ty: 26, zoneKey: "pantry" },
    ]);
  });

  test("listCollabDocs lists both template whiteboards with their keys", async () => {
    const { ownerId, spaceId, rows } = await newSpace("team_office");
    const { items } = await listCollabDocs(deps, ownerId, spaceId, { kind: "board", limit: 20 });
    const byKey = new Map(rows.map((r) => [r.templateObjectKey, r]));
    expect(items.map((d) => d.templateObjectKey).sort()).toEqual([
      "meeting-a-whiteboard",
      "meeting-b-whiteboard",
    ]);
    for (const doc of items) {
      const row = byKey.get(doc.templateObjectKey);
      expect(doc).toMatchObject({
        spaceItemId: row?.id,
        zoneId: row?.zoneId,
        name: "",
        boardPageId: null,
      });
    }
  });

  test("world sends the built-in note board, and listCollabDocs lists its note", async () => {
    const { ownerId, spaceId, rows } = await newSpace("team_office");
    const row = rows.find((r) => r.templateObjectKey === "meeting-b-note-board");
    if (!row) throw new Error("missing note board");
    const placed = await loadPlacedSpaceItems(deps, spaceId);
    expect(placed.map((item) => item.function).sort()).toEqual(["note_board", "recorder"]);
    expect(placed.find((item) => item.function === "note_board")).toMatchObject({
      spaceItemId: row.id,
      builtin: true,
      zoneId: row.zoneId,
    });
    const { items } = await listCollabDocs(deps, ownerId, spaceId, { kind: "note", limit: 20 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      spaceItemId: row.id,
      zoneId: row.zoneId,
      name: noteDocName(spaceId, row.id),
      templateObjectKey: "meeting-b-note-board",
    });
  });

  test("templates without a drawn map get no built-in rows yet", async () => {
    for (const key of ["club_house", "class_hall", "cozy_house"])
      expect((await newSpace(key)).rows).toEqual([]);
  });

  test("a built-in item cannot be stored", async () => {
    const { rows } = await newSpace("team_office");
    const cabinet = rows.find((r) => r.itemKey === "cabinet");
    expect(cabinet).toBeDefined();
    const store = deps.db
      .update(schema.spaceItems)
      .set({ tx: null, ty: null, zoneId: null, storedAt: new Date() })
      .where(eq(schema.spaceItems.id, cabinet?.id as string));
    expect(
      await store.then(
        () => "stored",
        (e: Error) => String(e.cause ?? e),
      ),
    ).toContain("space_items_stored");
  });

  test("a bought whiteboard is not built-in and is listed with a null key", async () => {
    const { ownerId, spaceId } = await newSpace("team_office");
    await adjustWallet(deps, {
      owner: { spaceId },
      currency: "coin",
      delta: 100,
      idempotencyKey: `seed:${spaceId}`,
    });
    await deps.db.update(schema.items).set({ retiredAt: null }).where(eq(schema.items.itemKey, "whiteboard"));
    const bought = await purchaseSpaceItem(deps, {
      spaceId,
      itemKey: "whiteboard",
      buyerId: ownerId,
      idempotencyKey: Bun.randomUUIDv7(),
      placement: { tx: 3, ty: 20 },
    });
    const [row] = await deps.db
      .select()
      .from(schema.spaceItems)
      .where(eq(schema.spaceItems.id, bought.spaceItemId));
    expect(row).toMatchObject({ builtin: false, templateObjectKey: null });
    const { items } = await listCollabDocs(deps, ownerId, spaceId, { kind: "board", limit: 20 });
    expect(items).toHaveLength(3);
    expect(items.find((d) => d.spaceItemId === bought.spaceItemId)?.templateObjectKey).toBeNull();
  });
});
