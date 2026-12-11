import {
  canAddBoardPage,
  defaultBoardPageName,
  duplicateBoardPageName,
  normalizeBoardPageName,
} from "@xom/core/rules/board-page";
import { collabAccess } from "@xom/core/rules/collab-access";
import { schema } from "@xom/db";
import type {
  BoardPage,
  CreateBoardPageRequest,
  ListBoardPagesResponse,
  OpenBoardResponse,
  RenameBoardPageRequest,
  ShowBoardPageRequest,
  SpaceItem,
} from "@xom/protocol";
import { and, asc, count, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { boardPages, collabDocs, items, spaceItems, spaces } = schema;

type BoardDeps = Pick<Deps, "db" | "clock" | "ids" | "collab">;

interface BoardItem {
  id: string;
  spaceId: string;
  boardPageId: string | null;
}

async function requireEditor(deps: Pick<Deps, "db">, spaceId: string, actorId: string): Promise<void> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (collabAccess(role) !== "edit") throw forbidden("Khách chỉ được xem bảng trắng.");
}

async function isInUse(
  deps: Pick<Deps, "collab">,
  spaceId: string,
  boardPageId: string,
  actorId: string,
): Promise<boolean> {
  try {
    return (await deps.collab.openUsers(spaceId, boardPageId)).some((userId) => userId !== actorId);
  } catch {
    return true;
  }
}

async function findBoardItem(deps: Pick<Deps, "db">, spaceItemId: string): Promise<BoardItem> {
  const [row] = await deps.db
    .select({ id: spaceItems.id, spaceId: spaceItems.spaceId, boardPageId: spaceItems.boardPageId })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .innerJoin(spaces, eq(spaces.id, spaceItems.spaceId))
    .where(and(eq(spaceItems.id, spaceItemId), eq(items.function, "whiteboard"), isNull(spaces.deletedAt)))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy bảng trắng.");
  return row;
}

async function selectPages(deps: Pick<Deps, "db">, where: SQL) {
  return deps.db
    .select({
      id: boardPages.id,
      spaceId: boardPages.spaceId,
      name: boardPages.name,
      createdBy: boardPages.createdBy,
      createdAt: boardPages.createdAt,
      updatedAt: boardPages.updatedAt,
      savedAt: collabDocs.updatedAt,
      shownItemId: spaceItems.id,
      shownTitle: items.name,
    })
    .from(boardPages)
    .leftJoin(spaceItems, eq(spaceItems.boardPageId, boardPages.id))
    .leftJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .leftJoin(
      collabDocs,
      sql`${collabDocs.name} = 'space/' || ${boardPages.spaceId}::text || '/board/' || ${boardPages.id}::text`,
    )
    .where(where)
    .orderBy(asc(boardPages.createdAt), asc(boardPages.id));
}

type PageRow = Awaited<ReturnType<typeof selectPages>>[number];

function toBoardPage(row: PageRow, inUse: boolean): BoardPage {
  const updatedAt = row.savedAt && row.savedAt > row.updatedAt ? row.savedAt : row.updatedAt;
  return {
    id: row.id,
    name: row.name,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    shownOn: row.shownItemId ? { spaceItemId: row.shownItemId, title: row.shownTitle ?? "" } : null,
    inUse,
  };
}

async function loadPage(
  deps: Pick<Deps, "db" | "collab">,
  boardPageId: string,
  actorId: string,
): Promise<BoardPage> {
  const [row] = await selectPages(deps, eq(boardPages.id, boardPageId));
  if (!row) throw notFound("Không tìm thấy trang bảng trắng.");
  return toBoardPage(row, await isInUse(deps, row.spaceId, row.id, actorId));
}

async function pageSpace(deps: Pick<Deps, "db">, boardPageId: string): Promise<string> {
  const [row] = await deps.db
    .select({ spaceId: boardPages.spaceId })
    .from(boardPages)
    .where(eq(boardPages.id, boardPageId))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy trang bảng trắng.");
  return row.spaceId;
}

function validName(name: string): string {
  const normalized = normalizeBoardPageName(name);
  if (!normalized) throw new AppError("validation_failed", "Tên trang phải dài từ 1 đến 60 ký tự.");
  return normalized;
}

const FULL_MESSAGE = "Xóm đã có đủ 30 trang bảng trắng. Hãy xoá bớt một trang trước.";

export async function listBoardPages(
  deps: Pick<Deps, "db" | "collab">,
  actorId: string,
  spaceId: string,
): Promise<ListBoardPagesResponse> {
  await requireMember(deps, spaceId, actorId);
  const rows = await selectPages(deps, eq(boardPages.spaceId, spaceId));
  const inUse = await Promise.all(rows.map((row) => isInUse(deps, spaceId, row.id, actorId)));
  return { items: rows.map((row, i) => toBoardPage(row, inUse[i] ?? true)) };
}

export async function createBoardPage(
  deps: BoardDeps,
  actorId: string,
  spaceId: string,
  input: CreateBoardPageRequest,
): Promise<BoardPage> {
  await requireEditor(deps, spaceId, actorId);
  const name = validName(input.name);
  const now = deps.clock.now();
  const id = deps.ids.uuid();
  await deps.db.transaction(async (tx) => {
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, spaceId)).for("no key update");
    const [total] = await tx.select({ n: count() }).from(boardPages).where(eq(boardPages.spaceId, spaceId));
    if (!canAddBoardPage(total?.n ?? 0)) throw conflict(FULL_MESSAGE);
    await tx
      .insert(boardPages)
      .values({ id, spaceId, name, createdBy: actorId, createdAt: now, updatedAt: now });
  });
  return loadPage(deps, id, actorId);
}

export async function renameBoardPage(
  deps: BoardDeps,
  actorId: string,
  boardPageId: string,
  input: RenameBoardPageRequest,
): Promise<BoardPage> {
  await requireEditor(deps, await pageSpace(deps, boardPageId), actorId);
  const name = validName(input.name);
  await deps.db
    .update(boardPages)
    .set({ name, updatedAt: deps.clock.now() })
    .where(eq(boardPages.id, boardPageId));
  return loadPage(deps, boardPageId, actorId);
}

export async function deleteBoardPage(deps: BoardDeps, actorId: string, boardPageId: string): Promise<void> {
  const spaceId = await pageSpace(deps, boardPageId);
  await requireEditor(deps, spaceId, actorId);
  await deps.db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: boardPages.id })
      .from(boardPages)
      .where(eq(boardPages.id, boardPageId))
      .for("update");
    if (!locked) throw notFound("Không tìm thấy trang bảng trắng.");
    if (await isInUse(deps, spaceId, boardPageId, actorId))
      throw conflict("Trang này đang có người mở nên chưa xoá được.");
    await tx.update(spaceItems).set({ boardPageId: null }).where(eq(spaceItems.boardPageId, boardPageId));
    await tx.delete(boardPages).where(eq(boardPages.id, boardPageId));
  });
  await deps.collab.deleteBoardDocument({ spaceId, boardPageId }).catch(() => undefined);
}

export async function duplicateBoardPage(
  deps: BoardDeps,
  actorId: string,
  boardPageId: string,
): Promise<BoardPage> {
  const spaceId = await pageSpace(deps, boardPageId);
  await requireEditor(deps, spaceId, actorId);
  const now = deps.clock.now();
  const id = deps.ids.uuid();
  await deps.db.transaction(async (tx) => {
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, spaceId)).for("no key update");
    const [source] = await tx
      .select({ name: boardPages.name })
      .from(boardPages)
      .where(eq(boardPages.id, boardPageId))
      .for("share");
    if (!source) throw notFound("Không tìm thấy trang bảng trắng.");
    const [total] = await tx.select({ n: count() }).from(boardPages).where(eq(boardPages.spaceId, spaceId));
    if (!canAddBoardPage(total?.n ?? 0)) throw conflict(FULL_MESSAGE);
    await tx.insert(boardPages).values({
      id,
      spaceId,
      name: duplicateBoardPageName(source.name),
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
    });
    try {
      await deps.collab.copyBoardDocument({ spaceId, fromBoardPageId: boardPageId, toBoardPageId: id });
    } catch {
      throw new AppError("unavailable", "Chưa sao chép được bản vẽ. Hãy thử lại sau ít phút.");
    }
  });
  return loadPage(deps, id, actorId);
}

async function toSpaceItem(deps: Pick<Deps, "db">, spaceItemId: string): Promise<SpaceItem> {
  const [row] = await deps.db
    .select({
      id: spaceItems.id,
      itemKey: spaceItems.itemKey,
      function: items.function,
      tx: spaceItems.tx,
      ty: spaceItems.ty,
      dir: spaceItems.dir,
      zoneId: spaceItems.zoneId,
      storedAt: spaceItems.storedAt,
      level: spaceItems.level,
      builtin: spaceItems.builtin,
      placedBy: spaceItems.placedBy,
    })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .where(eq(spaceItems.id, spaceItemId))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy bảng trắng.");
  return {
    spaceItemId: row.id,
    itemKey: row.itemKey,
    function: row.function,
    tx: row.tx,
    ty: row.ty,
    dir: row.dir,
    zoneId: row.zoneId,
    stored: row.storedAt !== null,
    level: row.level,
    builtin: row.builtin,
    placedBy: row.placedBy,
    state: null,
  };
}

export async function showBoardPage(
  deps: BoardDeps,
  actorId: string,
  spaceItemId: string,
  input: ShowBoardPageRequest,
): Promise<SpaceItem> {
  const board = await findBoardItem(deps, spaceItemId);
  await requireEditor(deps, board.spaceId, actorId);
  const pageId = input.boardPageId;
  const [target] = await deps.db
    .select({ id: boardPages.id })
    .from(boardPages)
    .where(and(eq(boardPages.id, pageId), eq(boardPages.spaceId, board.spaceId)))
    .limit(1);
  if (!target) throw notFound("Không tìm thấy trang bảng trắng.");
  const holderOf = async (db: Pick<Deps["db"], "select">) => {
    const [row] = await db
      .select({ id: spaceItems.id })
      .from(spaceItems)
      .where(eq(spaceItems.boardPageId, pageId))
      .limit(1);
    return row?.id ?? null;
  };
  const holderBefore = await holderOf(deps.db);
  const raced = () => conflict("Trang này vừa được người khác chuyển đi. Hãy tải lại rồi thử lại.");
  await deps.db.transaction(async (tx) => {
    const [page] = await tx
      .select({ id: boardPages.id })
      .from(boardPages)
      .where(eq(boardPages.id, pageId))
      .for("update");
    if (!page) throw notFound("Không tìm thấy trang bảng trắng.");
    const holder = await holderOf(tx);
    if (holder !== holderBefore) throw raced();
    const lockIds = [...new Set([board.id, ...(holder ? [holder] : [])])].sort();
    await tx
      .select({ id: spaceItems.id })
      .from(spaceItems)
      .where(inArray(spaceItems.id, lockIds))
      .orderBy(asc(spaceItems.id))
      .for("update");
    const [current] = await tx
      .select({ boardPageId: spaceItems.boardPageId })
      .from(spaceItems)
      .where(eq(spaceItems.id, board.id));
    if ((current?.boardPageId ?? null) !== board.boardPageId) throw raced();
    if (board.boardPageId === pageId) return;
    if (board.boardPageId && (await isInUse(deps, board.spaceId, board.boardPageId, actorId)))
      throw conflict("Bảng trắng này đang có người mở nên chưa đổi trang được.");
    if (await isInUse(deps, board.spaceId, pageId, actorId))
      throw conflict("Trang này đang có người mở nên chưa chuyển sang bảng trắng khác được.");
    if (holder) await tx.update(spaceItems).set({ boardPageId: null }).where(eq(spaceItems.id, holder));
    await tx
      .update(spaceItems)
      .set({ boardPageId: pageId, updatedAt: deps.clock.now() })
      .where(eq(spaceItems.id, board.id));
  });
  return toSpaceItem(deps, board.id);
}

export async function openBoard(
  deps: BoardDeps,
  actorId: string,
  spaceItemId: string,
): Promise<OpenBoardResponse> {
  const board = await findBoardItem(deps, spaceItemId);
  const { role } = await requireMember(deps, board.spaceId, actorId);
  if (board.boardPageId) return { page: await loadPage(deps, board.boardPageId, actorId) };
  if (collabAccess(role) !== "edit") return { page: null };
  const now = deps.clock.now();
  const id = deps.ids.uuid();
  const created = await deps.db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ boardPageId: spaceItems.boardPageId })
      .from(spaceItems)
      .where(eq(spaceItems.id, board.id))
      .for("update");
    if (locked?.boardPageId) return locked.boardPageId;
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, board.spaceId)).for("no key update");
    const [total] = await tx
      .select({ n: count() })
      .from(boardPages)
      .where(eq(boardPages.spaceId, board.spaceId));
    if (!canAddBoardPage(total?.n ?? 0)) return null;
    await tx.insert(boardPages).values({
      id,
      spaceId: board.spaceId,
      name: defaultBoardPageName((total?.n ?? 0) + 1),
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
    });
    await tx.update(spaceItems).set({ boardPageId: id, updatedAt: now }).where(eq(spaceItems.id, board.id));
    return id;
  });
  return { page: created ? await loadPage(deps, created, actorId) : null };
}
