import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import type { EventBus } from "@xom/core/ports/event-bus";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol";
import { and, eq, inArray } from "drizzle-orm";
import { fileUploadKey } from "#src/files/file-access.ts";
import {
  canAttachChatImage,
  canAttachChatImages,
  completeFile,
  createFile,
  deleteFile,
  FILE_CLEANUP_BATCH,
  getChatImage,
  getFile,
  getFileDownload,
  getFilePreview,
  getFileQuota,
  listSpaceFiles,
  purgeExpiredFiles,
  purgeFile,
  restoreFile,
  searchDocuments,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf, objectStore } = useServices("files");

const MB = 1024 * 1024;
const GB = 1024 * MB;
const DAY = 24 * 60 * 60 * 1000;
const PDF = new TextEncoder().encode("%PDF-1.7 hello");
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function capture() {
  const events: BusEvent[] = [];
  const eventBus: EventBus = {
    publish: async (e) => {
      events.push(e);
    },
    subscribe: async () => ({ stop: async () => {} }) as never,
  };
  return { d: { ...deps, eventBus }, events };
}

function putObject(key: string, body: Uint8Array) {
  const full = path.join(objectStore.baseDir, key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body);
}

const keyOf = (uploadUrl: string) => new URL(uploadUrl).pathname.replace("/dev/objects/", "");

const objectExists = (key: string) => fs.existsSync(path.join(objectStore.baseDir, key));

async function seed(visibility: "public" | "private" = "private") {
  const ownerId = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, ownerId);
  await deps.db.update(schema.spaces).set({ visibility }).where(eq(schema.spaces.id, spaceId));
  const add = async (role: "admin" | "member" | "guest") => {
    const userId = await makeUser(deps.db, role);
    await deps.db.insert(schema.spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  const memberId = await add("member");
  const otherId = await add("member");
  const adminId = await add("admin");
  const guestId = await add("guest");
  const strangerId = await makeUser(deps.db, "stranger");
  return { ownerId, spaceId, memberId, otherId, adminId, guestId, strangerId };
}

const pdfRequest = (name = "Báo cáo.pdf", sizeBytes = PDF.length) => ({
  name,
  contentType: "application/pdf",
  sizeBytes,
  zoneId: null,
  folder: null,
  source: "upload" as const,
});

async function uploaded(spaceId: string, userId: string, name = "Báo cáo.pdf", body = PDF) {
  const { d } = capture();
  const { fileId, uploadUrl } = await createFile(d, userId, spaceId, pdfRequest(name, body.length));
  putObject(keyOf(uploadUrl), body);
  await completeFile(d, userId, fileId);
  return fileId;
}

async function rowOf(fileId: string) {
  const [row] = await deps.db.select().from(schema.files).where(eq(schema.files.id, fileId));
  return row ?? null;
}

async function setFundTotal(spaceId: string, lifetimeEarned: number) {
  const updated = await deps.db
    .update(schema.wallets)
    .set({ lifetimeEarned })
    .where(and(eq(schema.wallets.spaceId, spaceId), eq(schema.wallets.currency, "coin")))
    .returning({ id: schema.wallets.id });
  if (updated.length === 0)
    await deps.db
      .insert(schema.wallets)
      .values({ spaceId, ownerKind: "space", currency: "coin", lifetimeEarned });
}

async function setFileSize(fileId: string, sizeBytes: number) {
  await deps.db.update(schema.files).set({ sizeBytes }).where(eq(schema.files.id, fileId));
}

describe("createFile", () => {
  test("a member gets a PUT URL for 5 minutes and a pending row in the cabinet", async () => {
    const { spaceId, memberId } = await seed();
    const out = await createFile(deps, memberId, spaceId, { ...pdfRequest(), folder: "Tuần 1" });
    expect(new Date(out.expiresAt).getTime() - clock.now().getTime()).toBe(5 * 60 * 1000);
    expect(out.uploadUrl).toContain(`spaces/${spaceId}/files/${out.fileId}`);
    expect(await rowOf(out.fileId)).toMatchObject({
      zoneId: null,
      folder: "Tuần 1",
      objectKey: `spaces/${spaceId}/files/${out.fileId}`,
      completedAt: null,
      uploadedBy: memberId,
    });
  });

  test("25 MB is allowed, one byte more is file_too_large", async () => {
    const { spaceId, memberId } = await seed();
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.pdf", 25 * MB)))).toBe("no error");
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.pdf", 25 * MB + 1)))).toBe(
      "file_too_large",
    );
  });

  test("a type outside the list, or an extension that does not match, is file_type_not_allowed", async () => {
    const { spaceId, memberId } = await seed();
    const exe = { ...pdfRequest("a.exe"), contentType: "application/x-msdownload" };
    expect(await codeOf(createFile(deps, memberId, spaceId, exe))).toBe("file_type_not_allowed");
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.png")))).toBe(
      "file_type_not_allowed",
    );
    const docx = { ...pdfRequest("Đề cương.DOCX"), contentType: DOCX };
    expect(await codeOf(createFile(deps, memberId, spaceId, docx))).toBe("no error");
  });

  test("the 1 GB quota counts pending and soft-deleted files", async () => {
    const { spaceId, memberId } = await seed();
    const big = await createFile(deps, memberId, spaceId, pdfRequest("big.pdf", 20 * MB));
    await deps.db
      .update(schema.files)
      .set({ sizeBytes: GB - 20, completedAt: clock.now(), deletedAt: clock.now() })
      .where(eq(schema.files.id, big.fileId));
    await createFile(deps, memberId, spaceId, pdfRequest("pending.pdf", 10));
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.pdf", 10)))).toBe("no error");
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("b.pdf", 1)))).toBe("quota_exceeded");
  });

  test("level 2 keeps 1 GB; from xóm level 3 the quota is 3 GB", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const filler = await createFile(deps, otherId, spaceId, pdfRequest("filler.pdf", 10));
    await setFileSize(filler.fileId, GB - 5);
    await setFundTotal(spaceId, 1_500);
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.pdf", 10)))).toBe("quota_exceeded");
    await setFundTotal(spaceId, 5_000);
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.pdf", 10)))).toBe("no error");
    await setFileSize(filler.fileId, 3 * GB - 20);
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("b.pdf", 10)))).toBe("no error");
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("c.pdf", 1)))).toBe("quota_exceeded");
  });

  test("another xóm's fund does not raise the quota", async () => {
    const { spaceId, memberId, otherId, ownerId } = await seed();
    const richSpaceId = await makeSpace(deps.db, ownerId);
    await setFundTotal(richSpaceId, 12_000);
    const filler = await createFile(deps, otherId, spaceId, pdfRequest("filler.pdf", 10));
    await setFileSize(filler.fileId, GB);
    expect(await codeOf(createFile(deps, memberId, spaceId, pdfRequest("a.pdf", 1)))).toBe("quota_exceeded");
  });

  test("a guest cannot upload, shelves and non-image chat files are refused, a stranger of a private xóm gets 404", async () => {
    const { spaceId, guestId, memberId, strangerId } = await seed();
    expect(await codeOf(createFile(deps, guestId, spaceId, pdfRequest()))).toBe("forbidden");
    const zoneId = Bun.randomUUIDv7();
    expect(await codeOf(createFile(deps, memberId, spaceId, { ...pdfRequest(), zoneId }))).toBe(
      "validation_failed",
    );
    expect(await codeOf(createFile(deps, memberId, spaceId, { ...pdfRequest(), source: "chat" }))).toBe(
      "file_type_not_allowed",
    );
    expect(await codeOf(createFile(deps, strangerId, spaceId, pdfRequest()))).toBe("not_found");
  });
});

describe("completeFile", () => {
  test("a good upload is completed once and emits file.added once", async () => {
    const { spaceId, memberId } = await seed();
    const { d, events } = capture();
    const { fileId, uploadUrl } = await createFile(d, memberId, spaceId, pdfRequest());
    putObject(keyOf(uploadUrl), PDF);
    const file = await completeFile(d, memberId, fileId);
    expect(file).toMatchObject({ fileId, name: "Báo cáo.pdf", sizeBytes: PDF.length, openCount: 0 });
    expect(await completeFile(d, memberId, fileId)).toEqual(file);
    expect(events.map((e) => [e.type, e.data])).toEqual([
      ["file.added", { fileId, uploaderId: memberId, zoneId: null, source: "upload", sizeBytes: PDF.length }],
    ]);
  });

  test("writing to the upload URL again after completion does not change the stored file", async () => {
    const { spaceId, memberId } = await seed();
    const { fileId, uploadUrl } = await createFile(deps, memberId, spaceId, pdfRequest());
    putObject(keyOf(uploadUrl), PDF);
    await completeFile(capture().d, memberId, fileId);
    const stored = path.join(objectStore.baseDir, `spaces/${spaceId}/files/${fileId}`);
    expect(objectExists(keyOf(uploadUrl))).toBe(false);

    putObject(keyOf(uploadUrl), new TextEncoder().encode("PK swapped after the check"));

    expect(new Uint8Array(fs.readFileSync(stored))).toEqual(PDF);
    await completeFile(capture().d, memberId, fileId);
    expect(new Uint8Array(fs.readFileSync(stored))).toEqual(PDF);
  });

  test("before the object exists it is a 400 and the row stays for a retry", async () => {
    const { spaceId, memberId } = await seed();
    const { fileId } = await createFile(deps, memberId, spaceId, pdfRequest());
    expect(await codeOf(completeFile(deps, memberId, fileId))).toBe("validation_failed");
    expect(await rowOf(fileId)).not.toBeNull();
  });

  test("a wrong size, a file over 25 MB or wrong magic bytes drops the object and the row", async () => {
    const { spaceId, memberId } = await seed();
    const zip = new TextEncoder().encode("PK\u0003\u0004 zip!!");
    const cases: [Uint8Array, string, number][] = [
      [new TextEncoder().encode("%PDF-1.7 longer body"), "validation_failed", PDF.length],
      [new Uint8Array(25 * MB + 1), "file_too_large", PDF.length],
      [zip, "file_type_not_allowed", zip.length],
    ];
    for (const [body, code, declared] of cases) {
      const { fileId, uploadUrl } = await createFile(deps, memberId, spaceId, pdfRequest("a.pdf", declared));
      const key = `spaces/${spaceId}/files/${fileId}`;
      putObject(keyOf(uploadUrl), body);
      expect(await codeOf(completeFile(deps, memberId, fileId))).toBe(code);
      expect((await rowOf(fileId))?.deletedAt).not.toBeNull();
      expect(await codeOf(completeFile(deps, memberId, fileId))).toBe("not_found");
      expect(objectExists(key)).toBe(false);
      expect(objectExists(keyOf(uploadUrl))).toBe(false);
    }
  });

  test("the quota is checked again with the real size", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const { fileId, uploadUrl } = await createFile(deps, memberId, spaceId, pdfRequest());
    const filler = await createFile(deps, otherId, spaceId, pdfRequest("filler.pdf", 10));
    await deps.db
      .update(schema.files)
      .set({ sizeBytes: GB - 5 })
      .where(eq(schema.files.id, filler.fileId));
    putObject(keyOf(uploadUrl), PDF);
    expect(await codeOf(completeFile(deps, memberId, fileId))).toBe("quota_exceeded");
    expect((await rowOf(fileId))?.deletedAt).not.toBeNull();
  });

  test("at xóm level 3 the real size is checked against 3 GB", async () => {
    const { spaceId, memberId, otherId } = await seed();
    await setFundTotal(spaceId, 5_000);
    const first = await createFile(deps, memberId, spaceId, pdfRequest("first.pdf"));
    const second = await createFile(deps, memberId, spaceId, pdfRequest("second.pdf"));
    const filler = await createFile(deps, otherId, spaceId, pdfRequest("filler.pdf", 10));
    await setFileSize(filler.fileId, GB);
    putObject(keyOf(first.uploadUrl), PDF);
    expect(await codeOf(completeFile(deps, memberId, first.fileId))).toBe("no error");
    await setFileSize(filler.fileId, 3 * GB - 2 * PDF.length + 1);
    putObject(keyOf(second.uploadUrl), PDF);
    expect(await codeOf(completeFile(deps, memberId, second.fileId))).toBe("quota_exceeded");
    expect((await rowOf(second.fileId))?.deletedAt).not.toBeNull();
  });

  test("someone else gets 404 for a pending file", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const { fileId, uploadUrl } = await createFile(deps, memberId, spaceId, pdfRequest());
    putObject(keyOf(uploadUrl), PDF);
    expect(await codeOf(completeFile(deps, otherId, fileId))).toBe("not_found");
  });
});

describe("listSpaceFiles", () => {
  test("lists completed, not deleted cabinet files newest first, with a cursor", async () => {
    const { spaceId, memberId, guestId } = await seed();
    const a = await uploaded(spaceId, memberId, "a.pdf");
    clock.advance(1000);
    const b = await uploaded(spaceId, memberId, "b.pdf");
    clock.advance(1000);
    const c = await uploaded(spaceId, memberId, "c.pdf");
    await createFile(deps, memberId, spaceId, pdfRequest("pending.pdf"));
    await deleteFile(capture().d, memberId, b);
    const first = await listSpaceFiles(deps, guestId, spaceId, { limit: 1 });
    expect(first.items.map((f) => f.fileId)).toEqual([c]);
    const second = await listSpaceFiles(deps, guestId, spaceId, { limit: 1, cursor: first.nextCursor! });
    expect(second.items.map((f) => f.fileId)).toEqual([a]);
    expect(second.nextCursor).toBeNull();
  });

  test("q matches part of the name without letter case, and % is not a wildcard", async () => {
    const { spaceId, memberId } = await seed();
    const report = await uploaded(spaceId, memberId, "Báo Cáo Tuần.pdf");
    await uploaded(spaceId, memberId, "Ghi chú.pdf");
    const percent = await uploaded(spaceId, memberId, "Giảm 50%.pdf");
    const names = async (q: string) =>
      (await listSpaceFiles(deps, memberId, spaceId, { q, limit: 20 })).items.map((f) => f.fileId);
    expect(await names("cáo tuần")).toEqual([report]);
    expect(await names("50%")).toEqual([percent]);
    expect(await names("%")).toEqual([percent]);
  });

  test("_ and \\ in q are plain characters, not a wildcard or an escape", async () => {
    const { spaceId, memberId } = await seed();
    const underscore = await uploaded(spaceId, memberId, "bai_1.pdf");
    await uploaded(spaceId, memberId, "baiX1.pdf");
    const backslash = await uploaded(spaceId, memberId, "lop\\a.pdf");
    await uploaded(spaceId, memberId, "lopa.pdf");
    const names = async (q: string) =>
      (await listSpaceFiles(deps, memberId, spaceId, { q, limit: 20 })).items.map((f) => f.fileId);
    expect(await names("bai_1")).toEqual([underscore]);
    expect(await names("_")).toEqual([underscore]);
    expect(await names("lop\\a")).toEqual([backslash]);
    expect(await names("\\")).toEqual([backslash]);
  });

  test("the trash is for owner/admin: deleted within 30 days, last deleted first", async () => {
    const { spaceId, memberId, adminId } = await seed();
    const old = await uploaded(spaceId, memberId, "old.pdf");
    const a = await uploaded(spaceId, memberId, "a.pdf");
    const b = await uploaded(spaceId, memberId, "b.pdf");
    await deleteFile(capture().d, memberId, old);
    clock.advance(31 * DAY);
    await deleteFile(capture().d, memberId, b);
    clock.advance(1000);
    await deleteFile(capture().d, memberId, a);
    const trash = await listSpaceFiles(deps, adminId, spaceId, { deleted: true, limit: 20 });
    expect(trash.items.map((f) => f.fileId)).toEqual([a, b]);
    expect(await codeOf(listSpaceFiles(deps, memberId, spaceId, { deleted: true, limit: 20 }))).toBe(
      "forbidden",
    );
  });

  test("a stranger of a private xóm gets 404, a public one 403; a shelf is refused", async () => {
    const priv = await seed("private");
    const pub = await seed("public");
    expect(await codeOf(listSpaceFiles(deps, priv.strangerId, priv.spaceId, { limit: 20 }))).toBe(
      "not_found",
    );
    expect(await codeOf(listSpaceFiles(deps, pub.strangerId, pub.spaceId, { limit: 20 }))).toBe("forbidden");
    expect(
      await codeOf(
        listSpaceFiles(deps, pub.memberId, pub.spaceId, { zoneId: Bun.randomUUIDv7(), limit: 20 }),
      ),
    ).toBe("validation_failed");
  });
});

describe("getFileQuota", () => {
  test("members see the used bytes against 1 GB; guests cannot", async () => {
    const { spaceId, memberId, guestId } = await seed();
    await uploaded(spaceId, memberId);
    await createFile(deps, memberId, spaceId, pdfRequest("pending.pdf", 100));
    expect(await getFileQuota(deps, memberId, spaceId, {})).toEqual({
      usedBytes: PDF.length + 100,
      maxBytes: GB,
      shelfFileCount: null,
      shelfCapacity: null,
    });
    expect(await codeOf(getFileQuota(deps, guestId, spaceId, {}))).toBe("forbidden");
  });

  test("the limit follows the xóm level: 1 GB at levels 1 and 2, 3 GB at levels 3 and 4", async () => {
    const { spaceId, memberId } = await seed();
    const maxBytes = async () => (await getFileQuota(deps, memberId, spaceId, {})).maxBytes;
    expect(await maxBytes()).toBe(GB);
    for (const [total, max] of [
      [1_499, GB],
      [1_500, GB],
      [4_999, GB],
      [5_000, 3 * GB],
      [12_000, 3 * GB],
    ] as const) {
      await setFundTotal(spaceId, total);
      expect(await maxBytes()).toBe(max);
    }
  });
});

describe("getFilePreview", () => {
  const documents = {
    extract: async (contentType: string, bytes: Uint8Array) => ({
      text: `${contentType}:${bytes.length}`,
      truncated: false,
    }),
  };

  async function uploadedText(spaceId: string, userId: string) {
    const { d } = capture();
    const body = new TextEncoder().encode("Xin chào");
    const { fileId, uploadUrl } = await createFile(d, userId, spaceId, {
      ...pdfRequest("ghi chú.txt", body.length),
      contentType: "text/plain",
    });
    putObject(keyOf(uploadUrl), body);
    await completeFile(d, userId, fileId);
    return { fileId, size: body.length };
  }

  test("returns the extracted text and counts as opening the file", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const { fileId, size } = await uploadedText(spaceId, memberId);
    const { d, events } = capture();
    expect(await getFilePreview({ ...d, documents }, otherId, fileId)).toEqual({
      text: `text/plain:${size}`,
      truncated: false,
    });
    expect(events.map((e) => e.type)).toEqual(["file.opened"]);
  });

  test("people outside the xóm, deleted files and types without text get no preview", async () => {
    const pub = await seed("public");
    const { fileId } = await uploadedText(pub.spaceId, pub.memberId);
    const pdf = await uploaded(pub.spaceId, pub.memberId);
    const d = { ...capture().d, documents };
    expect(await codeOf(getFilePreview(d, pub.strangerId, fileId))).toBe("not_found");
    expect(await codeOf(getFilePreview(d, pub.memberId, pdf))).toBe("not_found");
    await deleteFile(capture().d, pub.memberId, fileId);
    expect(await codeOf(getFilePreview(d, pub.memberId, fileId))).toBe("not_found");
  });

  test("a file that cannot be read is reported and not counted as opened", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const { fileId } = await uploadedText(spaceId, memberId);
    const { d, events } = capture();
    const broken = { extract: () => Promise.reject(new Error("damaged")) };
    expect(await codeOf(getFilePreview({ ...d, documents: broken }, otherId, fileId))).toBe("conflict");
    expect(events).toEqual([]);
  });
});

describe("getFile and getFileDownload", () => {
  test("pending and deleted files and people outside the xóm get 404", async () => {
    const pub = await seed("public");
    const pending = await createFile(deps, pub.memberId, pub.spaceId, pdfRequest());
    expect(await codeOf(getFile(deps, pub.otherId, pending.fileId))).toBe("not_found");
    const done = await uploaded(pub.spaceId, pub.memberId);
    expect(await codeOf(getFile(deps, pub.strangerId, done))).toBe("not_found");
    expect((await getFile(deps, pub.guestId, done)).fileId).toBe(done);
    await deleteFile(capture().d, pub.memberId, done);
    expect(await codeOf(getFile(deps, pub.memberId, done))).toBe("not_found");
    expect(await codeOf(getFileDownload(capture().d, pub.memberId, done))).toBe("not_found");
  });

  test("a signed URL for 5 minutes; the first open of each other person counts once", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const fileId = await uploaded(spaceId, memberId, "Tài liệu.pdf");
    const { d, events } = capture();
    const out = await getFileDownload(d, otherId, fileId);
    expect(new Date(out.expiresAt).getTime() - clock.now().getTime()).toBe(5 * 60 * 1000);
    const url = new URL(out.url);
    expect(url.searchParams.get("disposition")).toBe(
      `inline; filename="T_i li_u.pdf"; filename*=UTF-8''T%C3%A0i%20li%E1%BB%87u.pdf`,
    );
    await getFileDownload(d, otherId, fileId);
    await getFileDownload(d, memberId, fileId);
    expect(events.map((e) => [e.type, e.data])).toEqual([
      ["file.opened", { fileId, userId: otherId, uploaderId: memberId }],
    ]);
    const opens = await deps.db
      .select()
      .from(schema.fileOpens)
      .where(and(eq(schema.fileOpens.fileId, fileId)));
    expect(opens.map((o) => o.userId)).toEqual([otherId]);
    expect((await getFile(deps, memberId, fileId)).openCount).toBe(1);
  });
});

describe("deleteFile and restoreFile", () => {
  test("the uploader and owner/admin delete; another member cannot; file.removed is emitted", async () => {
    const { spaceId, memberId, otherId, adminId } = await seed();
    const mine = await uploaded(spaceId, memberId);
    const theirs = await uploaded(spaceId, otherId);
    const { d, events } = capture();
    expect(await codeOf(deleteFile(d, memberId, theirs))).toBe("forbidden");
    await deleteFile(d, memberId, mine);
    await deleteFile(d, adminId, theirs);
    expect(await codeOf(deleteFile(d, adminId, theirs))).toBe("not_found");
    expect(events.map((e) => e.data)).toEqual([
      { fileId: mine, zoneId: null, byUserId: memberId },
      { fileId: theirs, zoneId: null, byUserId: adminId },
    ]);
    expect(await rowOf(mine)).toMatchObject({ deletedBy: memberId });
  });

  test("owner/admin restore within 30 days; 409 when not deleted, 404 after 30 days, 403 for a member", async () => {
    const { spaceId, memberId, adminId, ownerId } = await seed();
    const fileId = await uploaded(spaceId, memberId);
    expect(await codeOf(restoreFile(deps, adminId, fileId))).toBe("conflict");
    await deleteFile(capture().d, memberId, fileId);
    expect(await codeOf(restoreFile(deps, memberId, fileId))).toBe("forbidden");
    clock.advance(30 * DAY - 1);
    expect((await restoreFile(deps, ownerId, fileId)).fileId).toBe(fileId);
    expect(await rowOf(fileId)).toMatchObject({ deletedAt: null, deletedBy: null });
    await deleteFile(capture().d, memberId, fileId);
    clock.advance(30 * DAY);
    expect(await codeOf(restoreFile(deps, adminId, fileId))).toBe("not_found");
  });
});

describe("purgeFile", () => {
  test("owner/admin delete a trashed file for good and free its quota; 409 when it is not in the trash", async () => {
    const { spaceId, memberId, adminId, ownerId } = await seed();
    const fileId = await uploaded(spaceId, memberId);
    expect(await codeOf(purgeFile(deps, adminId, fileId))).toBe("conflict");
    await deleteFile(capture().d, memberId, fileId);
    expect(await codeOf(purgeFile(deps, memberId, fileId))).toBe("forbidden");
    const before = (await getFileQuota(deps, ownerId, spaceId, {})).usedBytes;
    expect(before).toBe(PDF.length);
    await purgeFile(deps, adminId, fileId);
    expect(await rowOf(fileId)).toBeNull();
    expect(fs.existsSync(path.join(objectStore.baseDir, `spaces/${spaceId}/files/${fileId}`))).toBe(false);
    expect((await getFileQuota(deps, ownerId, spaceId, {})).usedBytes).toBe(0);
    expect(await codeOf(purgeFile(deps, adminId, fileId))).toBe("not_found");
  });

  test("a file of another xóm cannot be purged", async () => {
    const home = await seed();
    const away = await seed();
    const fileId = await uploaded(away.spaceId, away.memberId);
    await deleteFile(capture().d, away.memberId, fileId);
    expect(await codeOf(purgeFile(deps, home.ownerId, fileId))).toBe("not_found");
    expect(await rowOf(fileId)).not.toBeNull();
  });
});

describe("space isolation", () => {
  test("a file of another xóm is 404 for an owner, admin or member of this xóm, and is never listed", async () => {
    const home = await seed();
    const away = await seed();
    const fileId = await uploaded(away.spaceId, away.memberId);
    const pending = await createFile(deps, away.memberId, away.spaceId, pdfRequest("pending.pdf"));
    for (const userId of [home.ownerId, home.adminId, home.memberId]) {
      expect(await codeOf(getFile(deps, userId, fileId))).toBe("not_found");
      expect(await codeOf(getFileDownload(capture().d, userId, fileId))).toBe("not_found");
      expect(await codeOf(deleteFile(capture().d, userId, fileId))).toBe("not_found");
      expect(await codeOf(completeFile(capture().d, userId, pending.fileId))).toBe("not_found");
    }
    await deleteFile(capture().d, away.memberId, fileId);
    expect(await codeOf(restoreFile(deps, home.ownerId, fileId))).toBe("not_found");
    const listed = await listSpaceFiles(deps, home.ownerId, home.spaceId, { limit: 20 });
    const trash = await listSpaceFiles(deps, home.ownerId, home.spaceId, { deleted: true, limit: 20 });
    expect([...listed.items, ...trash.items].map((f) => f.fileId)).not.toContain(fileId);
  });
});

describe("purgeExpiredFiles", () => {
  test("a file deleted more than 30 days ago loses its object and its row, and frees the quota", async () => {
    const { spaceId, memberId } = await seed();
    const kept = await uploaded(spaceId, memberId, "kept.pdf");
    const fileId = await uploaded(spaceId, memberId, "old.pdf");
    const objectKey = `spaces/${spaceId}/files/${fileId}`;
    await deleteFile(capture().d, memberId, fileId);
    clock.advance(30 * DAY);
    await purgeExpiredFiles(deps);
    expect(await rowOf(fileId)).not.toBeNull();
    clock.advance(1);
    const result = await purgeExpiredFiles(deps);
    expect(result.trashed).toBeGreaterThanOrEqual(1);
    expect(await rowOf(fileId)).toBeNull();
    expect(objectExists(objectKey)).toBe(false);
    expect(await rowOf(kept)).not.toBeNull();
    expect((await getFileQuota(deps, memberId, spaceId, {})).usedBytes).toBe(PDF.length);
  });

  test("purging a file also removes whatever was written to its upload URL afterwards", async () => {
    const { spaceId, memberId } = await seed();
    const { fileId, uploadUrl } = await createFile(deps, memberId, spaceId, pdfRequest());
    putObject(keyOf(uploadUrl), PDF);
    await completeFile(capture().d, memberId, fileId);
    putObject(keyOf(uploadUrl), PDF);
    await deleteFile(capture().d, memberId, fileId);
    clock.advance(30 * DAY + 1);
    await purgeExpiredFiles(deps);
    expect(objectExists(keyOf(uploadUrl))).toBe(false);
  });

  test("an upload URL written again after completion or rejection is cleared once it has expired", async () => {
    const { spaceId, memberId } = await seed();
    const done = await createFile(deps, memberId, spaceId, pdfRequest("done.pdf"));
    putObject(keyOf(done.uploadUrl), PDF);
    await completeFile(capture().d, memberId, done.fileId);
    const refused = await createFile(deps, memberId, spaceId, pdfRequest("refused.pdf"));
    putObject(keyOf(refused.uploadUrl), new TextEncoder().encode("PK\u0003\u0004 not a pdf"));
    await codeOf(completeFile(deps, memberId, refused.fileId));
    putObject(keyOf(done.uploadUrl), PDF);
    putObject(keyOf(refused.uploadUrl), PDF);

    await purgeExpiredFiles(deps);
    expect(objectExists(keyOf(done.uploadUrl))).toBe(true);

    clock.advance(60 * 60 * 1000 + 1);
    await purgeExpiredFiles(deps);
    expect(objectExists(keyOf(done.uploadUrl))).toBe(false);
    expect(objectExists(keyOf(refused.uploadUrl))).toBe(false);
    expect(objectExists(`spaces/${spaceId}/files/${done.fileId}`)).toBe(true);
    expect((await getFileQuota(deps, memberId, spaceId, {})).usedBytes).toBe(PDF.length);

    clock.advance(23 * 60 * 60 * 1000);
    await purgeExpiredFiles(deps);
    expect(await rowOf(refused.fileId)).toBeNull();
    expect(await rowOf(done.fileId)).not.toBeNull();
  });

  test("sweeps upload keys older than 48 hours in batches and keeps fresh and served keys", async () => {
    const { spaceId, memberId } = await seed();
    const now = clock.now();
    const oldCreatedAt = new Date(now.getTime() - 48 * 60 * 60 * 1000 - 1);
    const oldIds = Array.from({ length: FILE_CLEANUP_BATCH + 5 }, () => Bun.randomUUIDv7());
    const freshId = Bun.randomUUIDv7();
    const oldObjectKeys = oldIds.map((id) => `spaces/${spaceId}/files/${id}`);
    const freshObjectKey = `spaces/${spaceId}/files/${freshId}`;
    await deps.db.insert(schema.files).values([
      ...oldIds.map((id) => ({
        id,
        spaceId,
        name: "old.pdf",
        objectKey: `spaces/${spaceId}/files/${id}`,
        sizeBytes: 1,
        mime: "application/pdf",
        uploadedBy: memberId,
        completedAt: oldCreatedAt,
        createdAt: oldCreatedAt,
        updatedAt: oldCreatedAt,
      })),
      {
        id: freshId,
        spaceId,
        name: "fresh.pdf",
        objectKey: freshObjectKey,
        sizeBytes: 1,
        mime: "application/pdf",
        uploadedBy: memberId,
        completedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    for (const objectKey of [...oldObjectKeys, freshObjectKey]) {
      putObject(objectKey, PDF);
      putObject(fileUploadKey(objectKey), PDF);
    }

    await purgeExpiredFiles(deps);

    for (const objectKey of oldObjectKeys) {
      expect(objectExists(fileUploadKey(objectKey))).toBe(false);
      expect(objectExists(objectKey)).toBe(true);
    }
    expect(objectExists(fileUploadKey(freshObjectKey))).toBe(true);
    expect(objectExists(freshObjectKey)).toBe(true);
  });

  test("an upload left pending for more than 24 hours loses its object and its row", async () => {
    const { spaceId, memberId } = await seed();
    const pending = await createFile(deps, memberId, spaceId, pdfRequest("left.pdf"));
    const objectKey = `spaces/${spaceId}/files/${pending.fileId}`;
    putObject(keyOf(pending.uploadUrl), PDF);
    clock.advance(24 * 60 * 60 * 1000);
    const fresh = await createFile(deps, memberId, spaceId, pdfRequest("fresh.pdf"));
    await purgeExpiredFiles(deps);
    expect(await rowOf(pending.fileId)).not.toBeNull();
    clock.advance(1);
    const result = await purgeExpiredFiles(deps);
    expect(result.abandoned).toBeGreaterThanOrEqual(1);
    expect(await rowOf(pending.fileId)).toBeNull();
    expect(objectExists(objectKey)).toBe(false);
    expect(await rowOf(fresh.fileId)).not.toBeNull();
    expect(await codeOf(completeFile(capture().d, memberId, pending.fileId))).toBe("not_found");
  });

  test("more expired rows than one batch are all purged in one run", async () => {
    const { spaceId, memberId } = await seed();
    const now = clock.now();
    const ids = Array.from({ length: FILE_CLEANUP_BATCH + 5 }, () => Bun.randomUUIDv7());
    await deps.db.insert(schema.files).values(
      ids.map((id) => ({
        id,
        spaceId,
        name: "old.pdf",
        objectKey: `spaces/${spaceId}/files/${id}`,
        sizeBytes: 1,
        mime: "application/pdf",
        uploadedBy: memberId,
        completedAt: now,
        deletedAt: now,
        createdAt: now,
        updatedAt: now,
      })),
    );
    clock.advance(30 * DAY + 1);
    expect((await purgeExpiredFiles(deps)).trashed).toBeGreaterThanOrEqual(ids.length);
    expect(await deps.db.select().from(schema.files).where(inArray(schema.files.id, ids))).toEqual([]);
  });
});

test("chat uploads must be verified before attachment and previews do not count as opens", async () => {
  const { spaceId, memberId, otherId, strangerId } = await seed();
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const { d, events } = capture();
  const { fileId, uploadUrl } = await createFile(d, memberId, spaceId, {
    name: "clip.png",
    contentType: "image/png",
    sizeBytes: png.length,
    zoneId: null,
    folder: "Ignored",
    source: "chat",
  });
  expect(await canAttachChatImage(d, spaceId, memberId, fileId)).toBe(false);
  expect(await codeOf(getChatImage(d, otherId, fileId))).toBe("not_found");
  putObject(keyOf(uploadUrl), png);
  expect(await completeFile(d, memberId, fileId)).toMatchObject({ source: "chat", folder: "Từ chat" });
  expect(await canAttachChatImage(d, spaceId, memberId, fileId)).toBe(true);
  expect(await canAttachChatImages(d, spaceId, memberId, [fileId])).toBe(true);
  expect(await canAttachChatImages(d, spaceId, memberId, [fileId, Bun.randomUUIDv7()])).toBe(false);
  expect(await canAttachChatImages(d, spaceId, memberId, [fileId, fileId])).toBe(false);
  expect(await canAttachChatImages(d, spaceId, memberId, Array(6).fill(fileId))).toBe(false);
  expect(await canAttachChatImage(d, spaceId, otherId, fileId)).toBe(false);
  expect(await canAttachChatImage(d, Bun.randomUUIDv7(), memberId, fileId)).toBe(false);
  expect(await codeOf(getChatImage(d, strangerId, fileId))).toBe("not_found");
  expect((await getChatImage(d, otherId, fileId)).url).toContain(fileId);
  expect(events.map((event) => event.type)).toEqual(["file.added"]);
  await deleteFile(d, memberId, fileId);
  expect(await canAttachChatImage(d, spaceId, memberId, fileId)).toBe(false);
  expect(await codeOf(getChatImage(d, otherId, fileId))).toBe("not_found");
});

test("owner/admin can read a trashed chat image for 30 days; members cannot", async () => {
  const { spaceId, memberId, otherId, adminId } = await seed();
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const { d } = capture();
  const { fileId, uploadUrl } = await createFile(d, memberId, spaceId, {
    name: "clip.png",
    contentType: "image/png",
    sizeBytes: png.length,
    zoneId: null,
    folder: "Ignored",
    source: "chat",
  });
  putObject(keyOf(uploadUrl), png);
  await completeFile(d, memberId, fileId);
  await deleteFile(d, memberId, fileId);
  expect((await getChatImage(d, adminId, fileId)).url).toContain(fileId);
  expect(await codeOf(getChatImage(d, otherId, fileId))).toBe("not_found");
  clock.advance(30 * DAY);
  expect(await codeOf(getChatImage(d, adminId, fileId))).toBe("not_found");
});

test("NPC upload ownership follows the authenticated member even with identical names", async () => {
  const { spaceId, memberId, otherId } = await seed();
  await deps.db
    .update(schema.users)
    .set({ displayName: "Alex" })
    .where(inArray(schema.users.id, [memberId, otherId]));
  const mine = await uploaded(spaceId, memberId, "one.pdf");
  const theirs = await uploaded(spaceId, otherId, "two.pdf");
  const all = await searchDocuments(deps, memberId, spaceId, { uploader: "Alex" });
  expect(all.find((row) => row.documentId === mine)?.uploadedByMe).toBe(true);
  expect(all.find((row) => row.documentId === theirs)?.uploadedByMe).toBe(false);
  expect(all[0]?.uploader).not.toHaveProperty("userId");
  expect(
    (await searchDocuments(deps, memberId, spaceId, { uploadedBy: "me" })).map((row) => row.documentId),
  ).toEqual([mine]);
});
