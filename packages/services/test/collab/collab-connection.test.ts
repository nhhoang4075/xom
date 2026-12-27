import { describe, expect, test } from "bun:test";
import { boardDocName, noteDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import {
  authenticateCollabConnection,
  issueAccessToken,
  loadCollabDocState,
  saveCollabDocState,
} from "#src/index.ts";
import { attachBoardPage, makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf } = useServices("collab_board_access");

async function setup() {
  const ownerId = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, ownerId);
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
  const boardId = deps.ids.uuid();
  await deps.db
    .insert(schema.spaceItems)
    .values({ id: boardId, spaceId, itemKey: "whiteboard", tx: 1, ty: 1 });
  await attachBoardPage(deps.db, spaceId, boardId);
  const join = async (role: "admin" | "member" | "guest") => {
    const userId = await makeUser(deps.db, role);
    await deps.db.insert(schema.spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  const tokenOf = async (userId: string) => (await issueAccessToken(deps, userId)).accessToken;
  return { ownerId, spaceId, documentName: boardDocName(spaceId, boardId), join, tokenOf };
}

describe("authenticateCollabConnection", () => {
  test("owner, admin and member edit; a guest only views", async () => {
    const { ownerId, spaceId, documentName, join, tokenOf } = await setup();
    const admin = await join("admin");
    const member = await join("member");
    const guest = await join("guest");
    const accessOf = async (userId: string) =>
      (await authenticateCollabConnection(deps, { token: await tokenOf(userId), documentName })).access;
    expect(await accessOf(ownerId)).toBe("edit");
    expect(await accessOf(admin)).toBe("edit");
    expect(await accessOf(member)).toBe("edit");
    expect(await accessOf(guest)).toBe("view");
    expect(await authenticateCollabConnection(deps, { token: await tokenOf(member), documentName })).toEqual({
      userId: member,
      name: "member",
      spaceId,
      access: "edit",
    });
  });

  test("a stranger and a banned member are forbidden", async () => {
    const { spaceId, documentName, join, tokenOf } = await setup();
    const stranger = await makeUser(deps.db, "stranger");
    const banned = await join("member");
    await deps.db.insert(schema.spaceBans).values({ spaceId, userId: banned });
    for (const userId of [stranger, banned])
      expect(
        await codeOf(authenticateCollabConnection(deps, { token: await tokenOf(userId), documentName })),
      ).toBe("forbidden");
  });

  test("a bad token is unauthenticated and a missing board is not_found", async () => {
    const { ownerId, spaceId, documentName, tokenOf } = await setup();
    expect(await codeOf(authenticateCollabConnection(deps, { token: "nope", documentName }))).toBe(
      "unauthenticated",
    );
    const token = await tokenOf(ownerId);
    for (const name of [boardDocName(spaceId, deps.ids.uuid()), "space/x/board/y"])
      expect(await codeOf(authenticateCollabConnection(deps, { token, documentName: name }))).toBe(
        "not_found",
      );
  });

  test("a page of another xóm cannot be opened through this xóm's name", async () => {
    const { ownerId, spaceId, tokenOf } = await setup();
    const otherOwner = await makeUser(deps.db, "other");
    const otherSpace = await makeSpace(deps.db, otherOwner);
    const [page] = await deps.db
      .insert(schema.boardPages)
      .values({ id: deps.ids.uuid(), spaceId: otherSpace, name: "Trang" })
      .returning();
    const token = await tokenOf(ownerId);
    expect(
      await codeOf(
        authenticateCollabConnection(deps, { token, documentName: boardDocName(spaceId, page!.id) }),
      ),
    ).toBe("not_found");
  });

  test("a soft-deleted space has no board: connect is not_found and nothing is saved", async () => {
    const { ownerId, spaceId, documentName, tokenOf } = await setup();
    await deps.db
      .update(schema.spaces)
      .set({ deletedAt: deps.clock.now() })
      .where(eq(schema.spaces.id, spaceId));
    expect(
      await codeOf(authenticateCollabConnection(deps, { token: await tokenOf(ownerId), documentName })),
    ).toBe("not_found");
    expect(
      await codeOf(
        saveCollabDocState(deps, { name: documentName, state: new Uint8Array([1]), contributions: [] }),
      ),
    ).toBe("not_found");
    expect(await loadCollabDocState(deps, documentName)).toBeNull();
  });

  test("a note opens on a note board of its own xóm only, and a guest only views it", async () => {
    const { ownerId, spaceId, join, tokenOf } = await setup();
    await deps.db
      .insert(schema.items)
      .values({
        itemKey: "note_board",
        kind: "furniture",
        function: "note_board",
        name: "Bảng ghi chú",
        footprintW: 2,
        footprintH: 1,
      })
      .onConflictDoNothing();
    const place = async (itemKey: string) => {
      const id = deps.ids.uuid();
      await deps.db.insert(schema.spaceItems).values({ id, spaceId, itemKey, tx: 5, ty: 1 });
      return id;
    };
    const noteBoard = await place("note_board");
    const documentName = noteDocName(spaceId, noteBoard);
    const open = async (userId: string, name = documentName) =>
      authenticateCollabConnection(deps, { token: await tokenOf(userId), documentName: name });
    expect((await open(await join("member"))).access).toBe("edit");
    expect((await open(await join("guest"))).access).toBe("view");
    const otherSpace = await makeSpace(deps.db, ownerId);
    for (const name of [
      noteDocName(spaceId, await place("whiteboard")),
      noteDocName(otherSpace, noteBoard),
      boardDocName(spaceId, noteBoard),
    ])
      expect(await codeOf(open(ownerId, name))).toBe("not_found");
    await saveCollabDocState(deps, { name: documentName, state: new Uint8Array([7]), contributions: [] });
    expect([...((await loadCollabDocState(deps, documentName)) ?? [])]).toEqual([7]);
  });
});
