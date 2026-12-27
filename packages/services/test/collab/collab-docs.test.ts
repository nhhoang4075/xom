import { describe, expect, test } from "bun:test";
import type { MemoryEventBus } from "@xom/adapters";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import {
  copyBoardState,
  deleteBoardState,
  findCollabDoc,
  loadCollabDocState,
  publishPendingCollabContributions,
  saveCollabDocState,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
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
    const pageId = deps.ids.uuid();
    await deps.db.insert(schema.boardPages).values({ id: pageId, spaceId, name: "Reward test page" });
    await deps.db
      .update(schema.spaceItems)
      .set({ boardPageId: pageId })
      .where(eq(schema.spaceItems.id, board.id));
    const name = boardDocName(spaceId, pageId);
    expect((await findCollabDoc(deps, name))?.zoneId).toBe(board.zoneId);
    expect(await findCollabDoc(deps, boardDocName(deps.ids.uuid(), pageId))).toBeNull();
    expect(await loadCollabDocState(deps, name)).toBeNull();

    const bus = deps.eventBus as MemoryEventBus;
    const seen: { busEventId: string; t: number; data: unknown }[] = [];
    const sub = await bus.subscribe(
      { group: "t", consumer: "t", types: ["collab.contributed"] },
      async ({ busEventId, t, data }) => {
        seen.push({ busEventId, t, data });
      },
    );
    try {
      const busEventId = deps.ids.uuid();
      const updatedAt = clock.now();
      const pending = {
        name,
        state: new Uint8Array([1, 2]),
        contributions: [{ busEventId, userId, updates: [{ id: deps.ids.uuid(), updatedAt }] }],
      };
      clock.advance(1000);
      await saveCollabDocState(deps, pending);
      expect([...(await loadCollabDocState(deps, name))!]).toEqual([1, 2]);

      await expect(
        publishPendingCollabContributions({
          ...deps,
          eventBus: {
            subscribe: bus.subscribe.bind(bus),
            async publish(event, options) {
              await bus.publish(event, options);
              throw new Error("Publish acknowledgment was lost");
            },
          },
        }),
      ).rejects.toThrow("Publish acknowledgment was lost");

      clock.advance(1000);
      await saveCollabDocState(deps, { ...pending, state: new Uint8Array([3]) });
      await publishPendingCollabContributions(deps);
      await publishPendingCollabContributions(deps);
      expect([...(await loadCollabDocState(deps, name))!]).toEqual([3]);
      const [row] = await deps.db.select().from(schema.collabDocs).where(eq(schema.collabDocs.name, name));
      expect(row!.updatedAt.getTime() - row!.createdAt.getTime()).toBe(1000);
      const updates = await deps.db.select().from(schema.collabRewardUpdates);
      expect(updates).toHaveLength(1);
      expect(updates[0]?.updatedAt).toEqual(updatedAt);
      expect(updates[0]?.publishedAt).toEqual(clock.now());
      await Bun.sleep(20);
      expect(seen).toEqual([
        {
          busEventId,
          t: updatedAt.getTime(),
          data: { collabDocId: pageId, kind: "board", userId, zoneId: null },
        },
      ]);
    } finally {
      await sub.stop();
    }
  });

  test("copyBoardState copies the saved drawing to a page whose row may not be visible yet; deleteBoardState removes only that doc", async () => {
    const userId = await makeUser(deps.db, "copy");
    const spaceId = await makeSpace(deps.db, userId);
    const from = deps.ids.uuid();
    const to = deps.ids.uuid();
    await deps.db.insert(schema.boardPages).values({ id: from, spaceId, name: "A" });
    await saveCollabDocState(deps, {
      name: boardDocName(spaceId, from),
      state: new Uint8Array([7, 8]),
      contributions: [],
    });
    await copyBoardState(deps, { spaceId, fromBoardPageId: from, toBoardPageId: to });
    expect([...(await loadCollabDocState(deps, boardDocName(spaceId, to)))!]).toEqual([7, 8]);
    const never = deps.ids.uuid();
    await copyBoardState(deps, { spaceId, fromBoardPageId: never, toBoardPageId: deps.ids.uuid() });
    expect(await loadCollabDocState(deps, boardDocName(spaceId, never))).toBeNull();
    await deleteBoardState(deps, { spaceId, boardPageId: to });
    expect(await loadCollabDocState(deps, boardDocName(spaceId, to))).toBeNull();
    expect(await loadCollabDocState(deps, boardDocName(spaceId, from))).not.toBeNull();
  });
});
