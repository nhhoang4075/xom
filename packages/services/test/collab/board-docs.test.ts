import { describe, expect, test } from "bun:test";
import type { MemoryEventBus } from "@xom/adapters";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { copyBoardState, deleteBoardState, findBoard, loadBoardState, saveBoardState } from "#src/index.ts";
import { attachBoardPage, makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock } = useServices("collab_board_docs");

describe("board documents", () => {
  test("only a whiteboard of the same space is a board, and its state survives a reload", async () => {
    const userId = await makeUser(deps.db, "board");
    const spaceId = await makeSpace(deps.db, userId);
    await deps.db
      .insert(schema.items)
      .values({
        itemKey: "whiteboard",
        kind: "furniture",
        function: "whiteboard",
        name: "Bảng trắng",
        footprintW: 1,
        footprintH: 1,
      })
      .onConflictDoNothing();
    const board = { id: deps.ids.uuid(), zoneId: null };
    await deps.db
      .insert(schema.spaceItems)
      .values({ id: board.id, spaceId, itemKey: "whiteboard", tx: 1, ty: 1 });
    await attachBoardPage(deps.db, spaceId, board.id);
    const name = boardDocName(spaceId, board.id);
    expect((await findBoard(deps, name))?.zoneId).toBe(board.zoneId);
    expect(await findBoard(deps, boardDocName(deps.ids.uuid(), board.id))).toBeNull();
    expect(await loadBoardState(deps, name)).toBeNull();

    const seen: unknown[] = [];
    await (deps.eventBus as MemoryEventBus).subscribe(
      { group: "t", consumer: "t", types: ["collab.contributed"] },
      async (event) => {
        seen.push(event.data);
      },
    );
    await saveBoardState(deps, { name, state: new Uint8Array([1, 2]), contributorIds: [userId] });
    clock.advance(1000);
    await saveBoardState(deps, { name, state: new Uint8Array([3]), contributorIds: [] });
    expect([...(await loadBoardState(deps, name))!]).toEqual([3]);
    const [row] = await deps.db.select().from(schema.collabDocs).where(eq(schema.collabDocs.name, name));
    expect(row!.updatedAt.getTime() - row!.createdAt.getTime()).toBe(1000);
    await Bun.sleep(20);
    expect(seen).toEqual([{ collabDocId: board.id, kind: "board", userId: userId, zoneId: board.zoneId }]);
  });

  test("copyBoardState copies the saved drawing to a page whose row may not be visible yet; deleteBoardState removes only that doc", async () => {
    const userId = await makeUser(deps.db, "copy");
    const spaceId = await makeSpace(deps.db, userId);
    const from = deps.ids.uuid();
    const to = deps.ids.uuid();
    await deps.db.insert(schema.boardPages).values({ id: from, spaceId, name: "A" });
    await saveBoardState(deps, {
      name: boardDocName(spaceId, from),
      state: new Uint8Array([7, 8]),
      contributorIds: [],
    });
    await copyBoardState(deps, { spaceId, fromBoardPageId: from, toBoardPageId: to });
    expect([...(await loadBoardState(deps, boardDocName(spaceId, to)))!]).toEqual([7, 8]);
    const never = deps.ids.uuid();
    await copyBoardState(deps, { spaceId, fromBoardPageId: never, toBoardPageId: deps.ids.uuid() });
    expect(await loadBoardState(deps, boardDocName(spaceId, never))).toBeNull();
    await deleteBoardState(deps, { spaceId, boardPageId: to });
    expect(await loadBoardState(deps, boardDocName(spaceId, to))).toBeNull();
    expect(await loadBoardState(deps, boardDocName(spaceId, from))).not.toBeNull();
  });
});
