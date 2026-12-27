import { describe, expect, test } from "bun:test";
import { boardDocName, noteDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { listCollabDocs, saveCollabDocState } from "#src/index.ts";
import { attachBoardPage, makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf } = useServices("collab_board_list");

async function seed() {
  await deps.db
    .insert(schema.items)
    .values([
      {
        itemKey: "whiteboard",
        kind: "furniture",
        function: "whiteboard",
        name: "Bảng trắng",
        footprintW: 1,
        footprintH: 1,
      },
      {
        itemKey: "note_board",
        kind: "furniture",
        function: "note_board",
        name: "Bảng ghi chú",
        footprintW: 1,
        footprintH: 1,
      },
    ])
    .onConflictDoNothing();
  const ownerId = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, ownerId);
  const place = async (itemKey: string, inSpace = spaceId, withPage = true) => {
    const id = deps.ids.uuid();
    await deps.db.insert(schema.spaceItems).values({ id, spaceId: inSpace, itemKey, tx: 1, ty: 1 });
    if (itemKey === "whiteboard" && withPage) await attachBoardPage(deps.db, inSpace, id);
    clock.advance(1000);
    return id;
  };
  return { ownerId, spaceId, place };
}

const list = (
  actor: string,
  spaceId: string,
  opts: { kind?: "board" | "note"; cursor?: string; limit?: number } = {},
) => listCollabDocs(deps, actor, spaceId, { limit: 20, ...opts });

describe("listCollabDocs", () => {
  test("lists the whiteboards and notes of the space, before they are ever saved", async () => {
    const { ownerId, spaceId, place } = await seed();
    const other = await makeSpace(deps.db, await makeUser(deps.db, "other"));
    const board = await place("whiteboard");
    const note = await place("note_board");
    await place("whiteboard", other);
    await place("note_board", other);
    const { items, nextCursor } = await list(ownerId, spaceId);
    expect(nextCursor).toBeNull();
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({
      collabDocId: note,
      spaceItemId: note,
      kind: "note",
      name: noteDocName(spaceId, note),
      title: "Bảng ghi chú",
      boardPageId: null,
      textPreview: "",
    });
    expect(items[0]).toMatchObject({
      collabDocId: board,
      spaceItemId: board,
      kind: "board",
      name: boardDocName(spaceId, board),
      title: "Bảng trắng",
      templateObjectKey: null,
      zoneId: null,
      textPreview: "",
    });
  });

  test("a built-in whiteboard reports the key of its template object", async () => {
    const { ownerId, spaceId } = await seed();
    const id = deps.ids.uuid();
    await deps.db.insert(schema.spaceItems).values({
      id,
      spaceId,
      itemKey: "whiteboard",
      tx: 7,
      ty: 3,
      builtin: true,
      templateObjectKey: "meeting-a-whiteboard",
    });
    const { items } = await list(ownerId, spaceId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ spaceItemId: id, templateObjectKey: "meeting-a-whiteboard" });
  });

  test("a board with no page lists an empty doc name and a null boardPageId; one with a page reports both", async () => {
    const { ownerId, spaceId, place } = await seed();
    const empty = await place("whiteboard", spaceId, false);
    const shown = await place("whiteboard");
    const { items } = await list(ownerId, spaceId);
    expect(items.find((d) => d.spaceItemId === empty)).toMatchObject({ name: "", boardPageId: null });
    expect(items.find((d) => d.spaceItemId === shown)).toMatchObject({
      name: boardDocName(spaceId, shown),
      boardPageId: shown,
    });
  });

  test("the collabDocId of a board is the page it shows, not its SpaceItem", async () => {
    const { ownerId, spaceId, place } = await seed();
    const pageId = await place("whiteboard");
    const board = await place("whiteboard", spaceId, false);
    await deps.db
      .update(schema.spaceItems)
      .set({ boardPageId: null })
      .where(eq(schema.spaceItems.id, pageId));
    await deps.db
      .update(schema.spaceItems)
      .set({ boardPageId: pageId })
      .where(eq(schema.spaceItems.id, board));
    const { items } = await list(ownerId, spaceId);
    expect(items.find((d) => d.spaceItemId === board)).toMatchObject({
      collabDocId: pageId,
      boardPageId: pageId,
      name: boardDocName(spaceId, pageId),
    });
  });

  test("a saved board reports its last save and preview; the list never writes", async () => {
    const { ownerId, spaceId, place } = await seed();
    const board = await place("whiteboard");
    const before = (await list(ownerId, spaceId)).items[0]?.updatedAt;
    clock.advance(60_000);
    await saveCollabDocState(deps, {
      name: boardDocName(spaceId, board),
      state: new Uint8Array([1]),
      contributions: [],
    });
    const after = (await list(ownerId, spaceId)).items[0]?.updatedAt;
    expect(after).toBe(clock.now().toISOString());
    expect(after).not.toBe(before);
    const rows = await deps.db.select().from(schema.collabDocs);
    expect(rows.filter((r) => r.spaceId === spaceId)).toHaveLength(1);
  });

  test("a saved note reports its text preview, and a later empty save clears it", async () => {
    const { ownerId, spaceId, place } = await seed();
    const name = noteDocName(spaceId, await place("note_board"));
    const save = (textPreview: string) =>
      saveCollabDocState(deps, { name, state: new Uint8Array([1]), textPreview, contributions: [] });
    const preview = async () => (await list(ownerId, spaceId, { kind: "note" })).items[0]?.textPreview;
    await save("Họp nhóm tuần");
    expect(await preview()).toBe("Họp nhóm tuần");
    await save("");
    expect(await preview()).toBe("");
  });

  test("pages with a signed cursor and filters by kind", async () => {
    const { ownerId, spaceId, place } = await seed();
    const ids = [await place("whiteboard"), await place("whiteboard"), await place("whiteboard")];
    const first = await list(ownerId, spaceId, { limit: 2 });
    expect(first.items.map((d) => d.collabDocId)).toEqual(ids.slice(0, 2));
    expect(first.nextCursor).not.toBeNull();
    const second = await list(ownerId, spaceId, { limit: 2, cursor: first.nextCursor as string });
    expect(second.items.map((d) => d.collabDocId)).toEqual(ids.slice(2));
    expect(second.nextCursor).toBeNull();
    expect(await codeOf(list(ownerId, spaceId, { cursor: "bad.cursor" }))).toBe("validation_failed");
    expect((await list(ownerId, spaceId, { kind: "note" })).items).toEqual([]);
    expect((await list(ownerId, spaceId, { kind: "board" })).items).toHaveLength(3);
  });

  test("a guest may read; a stranger gets not_found in a private xóm and forbidden in a public one", async () => {
    const { spaceId, place } = await seed();
    await place("whiteboard");
    const guest = await makeUser(deps.db, "guest");
    await deps.db.insert(schema.spaceMembers).values({ spaceId, userId: guest, role: "guest" });
    expect((await list(guest, spaceId)).items).toHaveLength(1);
    const stranger = await makeUser(deps.db, "stranger");
    expect(await codeOf(list(stranger, spaceId))).toBe("not_found");
    await deps.db.update(schema.spaces).set({ visibility: "public" }).where(eq(schema.spaces.id, spaceId));
    expect(await codeOf(list(stranger, spaceId))).toBe("forbidden");
    expect(await codeOf(list(guest, deps.ids.uuid()))).toBe("not_found");
  });
});
