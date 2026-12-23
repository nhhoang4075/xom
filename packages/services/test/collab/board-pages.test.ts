import { describe, expect, spyOn, test } from "bun:test";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import {
  createBoardPage,
  deleteBoardPage,
  deleteBoardState,
  duplicateBoardPage,
  listBoardPages,
  openBoard,
  publishPendingCollabContributions,
  renameBoardPage,
  showBoardPage,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf, collab } = useServices("collab_board_pages");

async function seed(role: "member" | "guest" | "admin" = "member") {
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
  collab.reachable = true;
  collab.users.clear();
  collab.copies.length = 0;
  collab.deleted.length = 0;
  const ownerId = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, ownerId);
  const userId = await makeUser(deps.db, role);
  await deps.db.insert(schema.spaceMembers).values({ spaceId, userId, role });
  const board = async (inSpace = spaceId) => {
    const id = deps.ids.uuid();
    await deps.db
      .insert(schema.spaceItems)
      .values({ id, spaceId: inSpace, itemKey: "whiteboard", tx: 1, ty: 1 });
    return id;
  };
  const page = async (name = "Trang", inSpace = spaceId) =>
    (await createBoardPage(deps, ownerId, inSpace, { name })).id;
  const shownOn = async (spaceItemId: string) =>
    (
      await deps.db
        .select({ page: schema.spaceItems.boardPageId })
        .from(schema.spaceItems)
        .where(eq(schema.spaceItems.id, spaceItemId))
    )[0]?.page ?? null;
  return { ownerId, spaceId, userId, board, page, shownOn };
}

describe("create, rename, list and delete", () => {
  test("a new page has the given name, no Board and nobody on it", async () => {
    const { ownerId, spaceId } = await seed();
    const created = await createBoardPage(deps, ownerId, spaceId, { name: "  Ý tưởng  " });
    expect(created).toMatchObject({ name: "Ý tưởng", createdBy: ownerId, shownOn: null, inUse: false });
    expect((await listBoardPages(deps, ownerId, spaceId)).items).toEqual([created]);
  });

  test("a name of 0 or 61 characters is refused, 60 is kept", async () => {
    const { ownerId, spaceId } = await seed();
    for (const name of ["", "   ", "a".repeat(61)])
      expect(await codeOf(createBoardPage(deps, ownerId, spaceId, { name }))).toBe("validation_failed");
    expect((await createBoardPage(deps, ownerId, spaceId, { name: "a".repeat(60) })).name).toHaveLength(60);
  });

  test("rename changes only the name", async () => {
    const { ownerId, spaceId, page } = await seed();
    const id = await page("Cũ");
    const renamed = await renameBoardPage(deps, ownerId, id, { name: "Mới" });
    expect(renamed).toMatchObject({ id, name: "Mới" });
    expect(await codeOf(renameBoardPage(deps, ownerId, id, { name: "" }))).toBe("validation_failed");
    expect((await listBoardPages(deps, ownerId, spaceId)).items.map((p) => p.name)).toEqual(["Mới"]);
  });

  test("the limit is 30 pages per xóm, another xóm is not counted", async () => {
    const { ownerId, spaceId } = await seed();
    for (let i = 0; i < 30; i++) await createBoardPage(deps, ownerId, spaceId, { name: `P${i}` });
    expect(await codeOf(createBoardPage(deps, ownerId, spaceId, { name: "P30" }))).toBe("conflict");
    const other = await makeSpace(deps.db, ownerId);
    expect((await createBoardPage(deps, ownerId, other, { name: "ok" })).name).toBe("ok");
  });

  test("30 concurrent creations leave exactly 30 pages", async () => {
    const { ownerId, spaceId } = await seed();
    const results = await Promise.allSettled(
      Array.from({ length: 34 }, (_, i) => createBoardPage(deps, ownerId, spaceId, { name: `P${i}` })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(30);
    expect((await listBoardPages(deps, ownerId, spaceId)).items).toHaveLength(30);
  });

  test("delete removes the page and leaves the Board that showed it with no page", async () => {
    const { ownerId, spaceId, board, page, shownOn } = await seed();
    const b = await board();
    const id = await page();
    await showBoardPage(deps, ownerId, b, { boardPageId: id });

    const name = boardDocName(spaceId, id);
    const sourceBusEventId = deps.ids.uuid();
    const updatedAt = clock.now();
    await deps.db.insert(schema.collabDocs).values({
      name,
      spaceId,
      kind: "board",
      yjsState: Uint8Array.of(1),
    });
    await deps.db.insert(schema.collabRewardUpdates).values({
      collabDocName: name,
      spaceId,
      zoneId: null,
      userId: ownerId,
      updatedAt,
      busEventId: sourceBusEventId,
    });

    const removeDrawing = spyOn(collab, "deleteBoardDocument").mockImplementation(async (input) => {
      collab.deleted.push(input);
      await deleteBoardState(deps, input);
    });
    try {
      await deleteBoardPage(deps, ownerId, id);
    } finally {
      removeDrawing.mockRestore();
    }

    expect(await shownOn(b)).toBeNull();
    expect(collab.deleted).toEqual([{ spaceId, boardPageId: id }]);
    expect((await deps.db.select().from(schema.boardPages).where(eq(schema.boardPages.id, id))).length).toBe(
      0,
    );
    expect(
      (await deps.db.select().from(schema.collabDocs).where(eq(schema.collabDocs.name, name))).length,
    ).toBe(0);
    const [evidence] = await deps.db
      .select()
      .from(schema.collabRewardUpdates)
      .where(eq(schema.collabRewardUpdates.collabDocName, name));
    expect(evidence).toMatchObject({ collabDocName: name, busEventId: sourceBusEventId, publishedAt: null });

    const publish = spyOn(deps.eventBus, "publish");
    await publishPendingCollabContributions(deps);
    await publishPendingCollabContributions(deps);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0]?.[0]).toMatchObject({
      busEventId: sourceBusEventId,
      type: "collab.contributed",
      data: { collabDocId: id, kind: "board", userId: ownerId, zoneId: null },
    });
    const [publishedEvidence] = await deps.db
      .select()
      .from(schema.collabRewardUpdates)
      .where(eq(schema.collabRewardUpdates.collabDocName, name));
    expect(publishedEvidence?.publishedAt).toEqual(clock.now());
    expect((await listBoardPages(deps, ownerId, spaceId)).items).toEqual([]);
    expect(await codeOf(deleteBoardPage(deps, ownerId, id))).toBe("not_found");
  });

  test("delete is refused while the page is in use, and when apps/collab cannot be reached", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const b = await board();
    const id = await page();
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    collab.setConnections(id, 2);
    expect(await codeOf(deleteBoardPage(deps, ownerId, id))).toBe("conflict");
    collab.setConnections(id, 0);
    collab.reachable = false;
    expect(await codeOf(deleteBoardPage(deps, ownerId, id))).toBe("conflict");
    expect(await shownOn(b)).toBe(id);
  });

  test("the list reports shownOn and inUse; an unreachable apps/collab reads as in use", async () => {
    const { ownerId, spaceId, board, page } = await seed();
    const b = await board();
    const shown = await page("A");
    const idle = await page("B");
    await showBoardPage(deps, ownerId, b, { boardPageId: shown });
    collab.setConnections(shown, 3);
    const byId = async () =>
      new Map((await listBoardPages(deps, ownerId, spaceId)).items.map((p) => [p.id, p]));
    expect((await byId()).get(shown)).toMatchObject({
      shownOn: { spaceItemId: b, title: "Bảng trắng" },
      inUse: true,
    });
    expect((await byId()).get(idle)).toMatchObject({ shownOn: null, inUse: false });
    collab.reachable = false;
    expect((await byId()).get(idle)?.inUse).toBe(true);
  });
});

describe("duplicate", () => {
  test("makes an independent page named '<name> (bản sao)' that no Board shows, and asks collab to copy the drawing", async () => {
    const { ownerId, spaceId, board, page, shownOn } = await seed();
    const b = await board();
    const id = await page("Kế hoạch");
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    const copy = await duplicateBoardPage(deps, ownerId, id);
    expect(copy).toMatchObject({
      name: "Kế hoạch (bản sao)",
      shownOn: null,
      inUse: false,
      createdBy: ownerId,
    });
    expect(copy.id).not.toBe(id);
    expect(collab.copies).toEqual([{ spaceId, fromBoardPageId: id, toBoardPageId: copy.id }]);
    expect(await shownOn(b)).toBe(id);
    await renameBoardPage(deps, ownerId, copy.id, { name: "Khác" });
    expect((await listBoardPages(deps, ownerId, spaceId)).items.find((p) => p.id === id)?.name).toBe(
      "Kế hoạch",
    );
  });

  test("is allowed while the page is in use", async () => {
    const { ownerId, page } = await seed();
    const id = await page();
    collab.setConnections(id, 4);
    expect((await duplicateBoardPage(deps, ownerId, id)).name).toBe("Trang (bản sao)");
  });

  test("a failed copy leaves no page behind", async () => {
    const { ownerId, spaceId, page } = await seed();
    const id = await page();
    collab.reachable = false;
    expect(await codeOf(duplicateBoardPage(deps, ownerId, id))).toBe("unavailable");
    collab.reachable = true;
    expect((await listBoardPages(deps, ownerId, spaceId)).items).toHaveLength(1);
  });

  test("is refused at 30 pages", async () => {
    const { ownerId, spaceId, page } = await seed();
    const id = await page();
    for (let i = 1; i < 30; i++) await createBoardPage(deps, ownerId, spaceId, { name: `P${i}` });
    expect(await codeOf(duplicateBoardPage(deps, ownerId, id))).toBe("conflict");
    expect(collab.copies).toEqual([]);
  });
});

describe("show a page on a Board", () => {
  test("a free page is shown and the previous page stays in the xóm", async () => {
    const { ownerId, spaceId, board, page, shownOn } = await seed();
    const b = await board();
    const first = await page("A");
    const second = await page("B");
    await showBoardPage(deps, ownerId, b, { boardPageId: first });
    const item = await showBoardPage(deps, ownerId, b, { boardPageId: second });
    expect(item).toMatchObject({ spaceItemId: b, function: "whiteboard", itemKey: "whiteboard" });
    expect(await shownOn(b)).toBe(second);
    const pages = (await listBoardPages(deps, ownerId, spaceId)).items;
    expect(pages.map((p) => p.shownOn?.spaceItemId ?? null)).toEqual([null, b]);
  });

  test("showing the page a Board already shows changes nothing, even while it is open", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const b = await board();
    const id = await page();
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    collab.setConnections(id, 1);
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    expect(await shownOn(b)).toBe(id);
  });

  test("a page on another Board that nobody has open moves here and that Board is left with no page", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const a = await board();
    const b = await board();
    const id = await page();
    await showBoardPage(deps, ownerId, a, { boardPageId: id });
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    expect(await shownOn(a)).toBeNull();
    expect(await shownOn(b)).toBe(id);
  });

  test("a page that is in use is refused and nothing changes", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const a = await board();
    const b = await board();
    const id = await page();
    await showBoardPage(deps, ownerId, a, { boardPageId: id });
    collab.setConnections(id, 1);
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: id }))).toBe("conflict");
    expect(await shownOn(a)).toBe(id);
    expect(await shownOn(b)).toBeNull();
  });

  test("a Board whose current page someone has open cannot change page", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const b = await board();
    const current = await page("A");
    const next = await page("B");
    await showBoardPage(deps, ownerId, b, { boardPageId: current });
    collab.setConnections(current, 1);
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: next }))).toBe("conflict");
    expect(await shownOn(b)).toBe(current);
  });

  test("an unreachable apps/collab is treated as in use", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const b = await board();
    const id = await page();
    collab.reachable = false;
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: id }))).toBe("conflict");
    expect(await shownOn(b)).toBeNull();
  });

  test("the caller's own connection to the page does not count: showing another page from inside the Board works", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const b = await board();
    const current = await page("A");
    const next = await page("B");
    await showBoardPage(deps, ownerId, b, { boardPageId: current });
    collab.setUsers(current, [ownerId, ownerId]);
    await showBoardPage(deps, ownerId, b, { boardPageId: next });
    expect(await shownOn(b)).toBe(next);
  });

  test("someone else on the Board's current page, or on the target page, still refuses even when the caller is there too", async () => {
    const { ownerId, userId, board, page, shownOn } = await seed();
    const b = await board();
    const other = await board();
    const current = await page("A");
    const next = await page("B");
    await showBoardPage(deps, ownerId, b, { boardPageId: current });
    await showBoardPage(deps, ownerId, other, { boardPageId: next });
    collab.setUsers(current, [ownerId, userId]);
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: next }))).toBe("conflict");
    collab.setUsers(current, [ownerId]);
    collab.setUsers(next, [userId]);
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: next }))).toBe("conflict");
    expect(await shownOn(b)).toBe(current);
  });

  test("the list reads inUse for the viewer: only the viewer on a page means not in use", async () => {
    const { ownerId, userId, spaceId, page } = await seed();
    const id = await page();
    collab.setUsers(id, [ownerId]);
    expect((await listBoardPages(deps, ownerId, spaceId)).items[0]?.inUse).toBe(false);
    expect((await listBoardPages(deps, userId, spaceId)).items[0]?.inUse).toBe(true);
  });

  test("two Boards asking for the same free page at once: exactly one wins", async () => {
    const { ownerId, board, page, shownOn } = await seed();
    const a = await board();
    const b = await board();
    const id = await page();
    for (let round = 0; round < 5; round++) {
      await deps.db.update(schema.spaceItems).set({ boardPageId: null });
      const results = await Promise.allSettled([
        showBoardPage(deps, ownerId, a, { boardPageId: id }),
        showBoardPage(deps, ownerId, b, { boardPageId: id }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const loser = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect((loser.reason as { code: string }).code).toBe("conflict");
      const holders = [await shownOn(a), await shownOn(b)].filter((x) => x === id);
      expect(holders).toHaveLength(1);
    }
  });

  test("a page of another xóm, an unknown page and a non-whiteboard item are not_found", async () => {
    const { ownerId, board, page } = await seed();
    const b = await board();
    const otherSpace = await makeSpace(deps.db, ownerId);
    const foreign = await page("Khác", otherSpace);
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: foreign }))).toBe("not_found");
    expect(await codeOf(showBoardPage(deps, ownerId, b, { boardPageId: deps.ids.uuid() }))).toBe("not_found");
    expect(await codeOf(showBoardPage(deps, ownerId, deps.ids.uuid(), { boardPageId: foreign }))).toBe(
      "not_found",
    );
  });
});

describe("permissions", () => {
  test("a guest may list and open but every write is forbidden", async () => {
    const { ownerId, spaceId, userId, board, page } = await seed("guest");
    const b = await board();
    const id = await page();
    expect((await listBoardPages(deps, userId, spaceId)).items).toHaveLength(1);
    expect(await codeOf(createBoardPage(deps, userId, spaceId, { name: "x" }))).toBe("forbidden");
    expect(await codeOf(renameBoardPage(deps, userId, id, { name: "x" }))).toBe("forbidden");
    expect(await codeOf(deleteBoardPage(deps, userId, id))).toBe("forbidden");
    expect(await codeOf(duplicateBoardPage(deps, userId, id))).toBe("forbidden");
    expect(await codeOf(showBoardPage(deps, userId, b, { boardPageId: id }))).toBe("forbidden");
    expect(await openBoard(deps, userId, b)).toEqual({ page: null });
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    expect((await openBoard(deps, userId, b)).page?.id).toBe(id);
  });

  test("an admin and a member write", async () => {
    for (const role of ["admin", "member"] as const) {
      const { userId, spaceId } = await seed(role);
      expect((await createBoardPage(deps, userId, spaceId, { name: role })).name).toBe(role);
    }
  });

  test("a non-member gets not_found in a private xóm and forbidden in a public one", async () => {
    const { spaceId, board, page } = await seed();
    const b = await board();
    const id = await page();
    const stranger = await makeUser(deps.db, "stranger");
    const attempts = () => [
      () => listBoardPages(deps, stranger, spaceId),
      () => createBoardPage(deps, stranger, spaceId, { name: "x" }),
      () => renameBoardPage(deps, stranger, id, { name: "x" }),
      () => deleteBoardPage(deps, stranger, id),
      () => duplicateBoardPage(deps, stranger, id),
      () => showBoardPage(deps, stranger, b, { boardPageId: id }),
      () => openBoard(deps, stranger, b),
    ];
    for (const attempt of attempts()) expect(await codeOf(attempt())).toBe("not_found");
    await deps.db.update(schema.spaces).set({ visibility: "public" }).where(eq(schema.spaces.id, spaceId));
    for (const attempt of attempts()) expect(await codeOf(attempt())).toBe("forbidden");
  });
});

describe("open a Board", () => {
  test("a Board with no page gets an empty page on first open, and the same page afterwards", async () => {
    const { ownerId, spaceId, board, shownOn } = await seed();
    const b = await board();
    const first = await openBoard(deps, ownerId, b);
    expect(first.page).toMatchObject({ name: "Trang 1", createdBy: ownerId, shownOn: { spaceItemId: b } });
    expect(await shownOn(b)).toBe(first.page?.id ?? null);
    expect((await openBoard(deps, ownerId, b)).page?.id).toBe(first.page?.id);
    expect((await listBoardPages(deps, ownerId, spaceId)).items).toHaveLength(1);
  });

  test("two people opening a new Board at once create one page", async () => {
    const { ownerId, spaceId, userId, board } = await seed();
    const b = await board();
    const [one, two] = await Promise.all([openBoard(deps, ownerId, b), openBoard(deps, userId, b)]);
    expect(one.page?.id).toBe(two.page?.id ?? "");
    expect((await listBoardPages(deps, ownerId, spaceId)).items).toHaveLength(1);
  });

  test("at 30 pages the Board is left without a page", async () => {
    const { ownerId, spaceId, board, shownOn } = await seed();
    for (let i = 0; i < 30; i++) await createBoardPage(deps, ownerId, spaceId, { name: `P${i}` });
    const b = await board();
    expect(await openBoard(deps, ownerId, b)).toEqual({ page: null });
    expect(await shownOn(b)).toBeNull();
  });

  test("a Board that is not a whiteboard is not_found", async () => {
    const { ownerId, spaceId } = await seed();
    await deps.db
      .insert(schema.items)
      .values({ itemKey: "shelf_x", kind: "furniture", name: "Kệ", footprintW: 1, footprintH: 1 })
      .onConflictDoNothing();
    const id = deps.ids.uuid();
    await deps.db.insert(schema.spaceItems).values({ id, spaceId, itemKey: "shelf_x", tx: 2, ty: 2 });
    expect(await codeOf(openBoard(deps, ownerId, id))).toBe("not_found");
  });
});

describe("deleting a xóm", () => {
  test("removes its pages together with the Boards that show them", async () => {
    const { ownerId, spaceId, board, page } = await seed();
    const b = await board();
    const id = await page();
    await showBoardPage(deps, ownerId, b, { boardPageId: id });
    await deps.db.delete(schema.spaces).where(eq(schema.spaces.id, spaceId));
    const pages = await deps.db
      .select()
      .from(schema.boardPages)
      .where(eq(schema.boardPages.spaceId, spaceId));
    expect(pages).toEqual([]);
  });
});
