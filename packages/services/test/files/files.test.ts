import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import type { EventBus } from "@xom/core/ports/event-bus";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import {
  completeFile,
  createFile,
  deleteFile,
  getFile,
  getFileDownload,
  getFileQuota,
  listSpaceFiles,
  restoreFile,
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
  const { fileId } = await createFile(d, userId, spaceId, pdfRequest(name, body.length));
  putObject(`spaces/${spaceId}/files/${fileId}`, body);
  await completeFile(d, userId, fileId);
  return fileId;
}

async function rowOf(fileId: string) {
  const [row] = await deps.db.select().from(schema.files).where(eq(schema.files.id, fileId));
  return row ?? null;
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

  test("a guest cannot upload, a shelf and chat source are refused, a stranger of a private xóm gets 404", async () => {
    const { spaceId, guestId, memberId, strangerId } = await seed();
    expect(await codeOf(createFile(deps, guestId, spaceId, pdfRequest()))).toBe("forbidden");
    const zoneId = Bun.randomUUIDv7();
    expect(await codeOf(createFile(deps, memberId, spaceId, { ...pdfRequest(), zoneId }))).toBe(
      "validation_failed",
    );
    expect(await codeOf(createFile(deps, memberId, spaceId, { ...pdfRequest(), source: "chat" }))).toBe(
      "validation_failed",
    );
    expect(await codeOf(createFile(deps, strangerId, spaceId, pdfRequest()))).toBe("not_found");
  });
});

describe("completeFile", () => {
  test("a good upload is completed once and emits file.added once", async () => {
    const { spaceId, memberId } = await seed();
    const { d, events } = capture();
    const { fileId } = await createFile(d, memberId, spaceId, pdfRequest());
    putObject(`spaces/${spaceId}/files/${fileId}`, PDF);
    const file = await completeFile(d, memberId, fileId);
    expect(file).toMatchObject({ fileId, name: "Báo cáo.pdf", sizeBytes: PDF.length, openCount: 0 });
    expect(await completeFile(d, memberId, fileId)).toEqual(file);
    expect(events.map((e) => [e.type, e.data])).toEqual([
      ["file.added", { fileId, uploaderId: memberId, zoneId: null, source: "upload", sizeBytes: PDF.length }],
    ]);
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
      const { fileId } = await createFile(deps, memberId, spaceId, pdfRequest("a.pdf", declared));
      const key = `spaces/${spaceId}/files/${fileId}`;
      putObject(key, body);
      expect(await codeOf(completeFile(deps, memberId, fileId))).toBe(code);
      expect(await rowOf(fileId)).toBeNull();
      expect(objectExists(key)).toBe(false);
    }
  });

  test("the quota is checked again with the real size", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const { fileId } = await createFile(deps, memberId, spaceId, pdfRequest());
    const filler = await createFile(deps, otherId, spaceId, pdfRequest("filler.pdf", 10));
    await deps.db
      .update(schema.files)
      .set({ sizeBytes: GB - 5 })
      .where(eq(schema.files.id, filler.fileId));
    putObject(`spaces/${spaceId}/files/${fileId}`, PDF);
    expect(await codeOf(completeFile(deps, memberId, fileId))).toBe("quota_exceeded");
    expect(await rowOf(fileId)).toBeNull();
  });

  test("someone else gets 404 for a pending file", async () => {
    const { spaceId, memberId, otherId } = await seed();
    const { fileId } = await createFile(deps, memberId, spaceId, pdfRequest());
    putObject(`spaces/${spaceId}/files/${fileId}`, PDF);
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
